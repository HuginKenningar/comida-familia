import { db, getMeta, onLocalChange, setMeta, type RecordRow } from './db';
import type { Catalog, CatalogCategory, Kind, Product } from './types';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

interface Options { code?: string; timeout?: number; signal?: AbortSignal }

/** Toda petición tiene un límite: con la app en segundo plano, un móvil puede dejarla colgada para siempre. */
async function call<T>(path: string, init: RequestInit = {}, { code, timeout = 15_000, signal }: Options = {}): Promise<T> {
  const key = code ?? (await getMeta<string>('code')) ?? '';
  const control = new AbortController();
  const stop = () => control.abort();
  let late = false;
  const timer = setTimeout(() => { late = true; stop(); }, timeout);
  signal?.addEventListener('abort', stop);
  if (signal?.aborted) stop();
  try {
    const res = await fetch(`/api/${path}`, { ...init, signal: control.signal, headers: { 'content-type': 'application/json', 'x-family-code': key } });
    const body = await res.json().catch((e) => { if (control.signal.aborted) throw e; return null; }) as (T & { error?: string }) | null;
    if (!res.ok || !body) {
      throw new ApiError(body?.error ?? (res.status === 429 ? 'Hoy se ha llegado al límite gratuito. Mañana volverá a funcionar.' : 'El servidor no responde. Prueba dentro de un rato.'), res.status);
    }
    return body;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw late ? new ApiError('El servidor tarda demasiado. Prueba dentro de un rato.', 408) : new ApiError('No hay conexión.', 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

// ───────────── Familia ─────────────
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(64));
  // Se descartan los valores que harían unas letras más probables que otras.
  const letters = [...bytes].filter((b) => b < 248).slice(0, 12).map((b) => ALPHABET[b % 31]).join('');
  return letters.match(/.{4}/g)!.join('-');
}
export const familyExists = async () => (await call<{ exists: boolean }>('family')).exists;
export async function createFamily() {
  const code = newCode();
  await call('family', { method: 'POST', body: JSON.stringify({ code }) });
  await setMeta('onboarding', true);
  await setMeta('code', code);
  return code;
}
export async function joinFamily(code: string) {
  await call('family', { method: 'PUT' }, { code });
  await useCode(code.trim().toUpperCase());
  // La que esté en marcha lleva el código anterior.
  dropStuck(0);
  await sync();
}

/**
 * Cambia el código de la familia. El nuevo se guarda antes de enviarlo: si se corta la conexión no se sabe cuál de los
 * dos vale, y así este móvil puede probar ambos y no se queda fuera.
 */
export async function changeCode() {
  // Si un intento anterior se quedó a medias, se termina ese: el servidor puede tenerlo ya.
  const next = (await getMeta<string>('nextCode')) ?? newCode();
  await setMeta('nextCode', next);
  try { await call('family', { method: 'PATCH', body: JSON.stringify({ code: next }) }); }
  catch (e) { if (!(await adoptNext())) throw e; return; }
  await useCode(next);
}

const useCode = (code: string) => db.transaction('rw', db.meta, async () => {
  await db.meta.put({ key: 'code', value: code });
  await db.meta.delete('nextCode');
});

/** Pasa a usar el código que estaba a medio cambiar, si el servidor ya lo acepta. */
async function adoptNext() {
  const next = await getMeta<string>('nextCode');
  if (!next) return false;
  try { await call('family', { method: 'PUT' }, { code: next }); } catch { return false; }
  await useCode(next);
  return true;
}

// ───────────── Sincronización ─────────────
export type SyncStatus = 'ok' | 'sincronizando' | 'sin-conexion' | 'error' | 'codigo' | 'limite';
let status: SyncStatus = 'ok';
const watchers = new Set<() => void>();
export const subscribeSync = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };
export const syncStatus = () => status;
const setStatus = (s: SyncStatus) => { if (s !== status) { status = s; watchers.forEach((fn) => fn()); } };

let synced: number | undefined;
/** Cuándo se habló por última vez con el servidor. */
export const lastSync = () => synced;

interface Wire { k: Kind; i: string; d: string | null; u: number }
interface Run { started: number; control: AbortController; done: Promise<void> }
const BATCH = 200;
let current: Run | undefined;
let tried = 0;
/** Cuánto esperar para preguntar otra vez: crece con cada fallo, para no insistir a un servidor que no puede. */
let pause = 0;
let again = false;

/** Envía lo pendiente y recibe lo nuevo. Si ya hay una en marcha, se repite al terminar. */
export function sync(): Promise<void> {
  if (current) { again = true; return current.done; }
  const run: Run = { started: Date.now(), control: new AbortController(), done: Promise.resolve() };
  current = run;
  tried = run.started;
  run.done = (async () => {
    try {
      do { again = false; await round(run); } while (again && current === run);
      if (current === run) { pause = 0; setStatus('ok'); }
    } catch (e) {
      if (current !== run) return;
      const code = e instanceof ApiError ? e.status : -1;
      pause = Math.min(pause ? pause * 2 : 5_000, code === 0 ? 15_000 : 60_000);
      setStatus(code === 0 ? 'sin-conexion' : code === 401 ? 'codigo' : code === 429 ? 'limite' : 'error');
      if (code === -1) console.error(e);
    } finally { if (current === run) current = undefined; }
  })();
  return run.done;
}

/** Da por perdida la que está en marcha si lleva demasiado. Lo que no llegó a enviar sigue pendiente. */
function dropStuck(limit: number) {
  if (!current || Date.now() - current.started < limit) return;
  const lost = current;
  current = undefined;
  lost.control.abort();
}

export function syncNow() {
  dropStuck(5_000);
  return sync();
}

async function round(run: Run) {
  if (!(await getMeta('code'))) return;
  for (;;) {
    run.started = Date.now();
    const dirty = await db.records.where('dirty').equals(1).limit(BATCH).toArray();
    if (dirty.length && status === 'ok') setStatus('sincronizando');
    const since = (await getMeta<number>('rev')) ?? 0;
    const code = await getMeta<string>('code');
    const send = () => call<{ rev: number; changes: Wire[] }>('sync', {
      method: 'POST',
      body: JSON.stringify({
        since, changes: dirty.map((r): Wire => ({ k: r.kind, i: r.id, d: r.data === null ? null : JSON.stringify(r.data), u: r.updated })),
      }),
    }, { signal: run.control.signal });
    const res = await send().catch(async (e) => {
      // Puede haberse cambiado aquí mismo mientras se enviaba.
      if (e instanceof ApiError && e.status === 401 && ((await getMeta('code')) !== code || await adoptNext())) return send();
      throw e;
    });
    if (dirty.length || res.changes.length || res.rev !== since) await apply(dirty, since, res);
    synced = Date.now();
    watchers.forEach((fn) => fn());
    if (dirty.length < BATCH) return;
  }
}

const apply = (dirty: RecordRow[], since: number, res: { rev: number; changes: Wire[] }) =>
  db.transaction('rw', db.records, db.meta, async () => {
    const sent = await db.records.bulkGet(dirty.map((r) => r.key));
    // Lo que se haya vuelto a cambiar mientras tanto sigue pendiente.
    await db.records.bulkPut(sent.flatMap((r, i) => (r && r.updated === dirty[i].updated ? [{ ...r, dirty: 0 as const }] : [])));
    // Otra pestaña, o una petición más reciente, ya ha traído todo esto: aplicarlo sería volver atrás.
    const stored = ((await db.meta.get('rev'))?.value as number | undefined) ?? 0;
    if (stored > since && stored >= res.rev) return;
    const keys = res.changes.map((c) => `${c.k}/${c.i}`);
    const local = await db.records.bulkGet(keys);
    const rows = res.changes.flatMap((c, i): RecordRow[] => (local[i]?.dirty && local[i]!.updated > c.u ? [] : [{
      key: keys[i], kind: c.k, id: c.i, data: c.d === null ? null : JSON.parse(c.d), updated: c.u, dirty: 0,
    }]));
    await db.records.bulkPut(rows);
    await db.meta.put({ key: 'rev', value: res.rev });
  });

const IN_USE = 120_000;

/**
 * Sincroniza al cambiar algo, al volver a la app y al recuperar la red. Además pregunta por cambios de los demás
 * cada 5 segundos mientras se usa la app y cada 20 si solo está a la vista.
 */
export function startSync() {
  let used = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(timer); timer = setTimeout(sync, 400); };
  const touch = () => { used = Date.now(); };
  const tick = () => {
    dropStuck(30_000);
    const now = Date.now();
    const idle = now - used > IN_USE;
    if (current || now - tried < pause || (idle && (document.visibilityState !== 'visible' || now - tried < 20_000))) return;
    void sync();
  };
  // En iOS no siempre llega «visibilitychange» al volver a una app instalada, así que se escuchan varios avisos.
  const wake = () => {
    if (document.visibilityState === 'hidden') return;
    touch();
    dropStuck(5_000);
    if (!current) void sync();
  };
  const stop = onLocalChange(soon);
  const interval = setInterval(tick, 5_000);
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('pointerdown', touch);
  for (const e of ['pageshow', 'focus', 'online']) window.addEventListener(e, wake);
  void sync();
  return () => {
    stop(); clearTimeout(timer); clearInterval(interval);
    document.removeEventListener('visibilitychange', wake);
    document.removeEventListener('pointerdown', touch);
    for (const e of ['pageshow', 'focus', 'online']) window.removeEventListener(e, wake);
  };
}

// ───────────── Catálogo de Mercadona ─────────────
// Aquí el servidor espera a su vez a Mercadona.
const SLOW = { timeout: 30_000 };

export const findWarehouse = async (postalCode: string) =>
  (await call<{ warehouse: string }>(`mercadona/warehouse/${postalCode}`, {}, SLOW)).warehouse;

/** Descarga el catálogo entero del almacén de la familia. Si algo falla no se cambia el que hay. */
export async function downloadCatalog(wh: string, onProgress?: (ratio: number) => void): Promise<Catalog> {
  const { data: categories } = await call<{ data: CatalogCategory[] }>('mercadona/categories', {}, SLOW);
  const products = new Map<string, Product>();
  let oldest = Date.now();
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < categories.length) {
      const category = categories[next++];
      const res = await call<{ fetched: number; data: Product[] }>(`mercadona/categories/${category.id}?wh=${wh}`, {}, SLOW)
        .catch((e) => { next = categories.length; throw e; });
      oldest = Math.min(oldest, res.fetched);
      for (const p of res.data) if (!products.has(p.id)) products.set(p.id, p);
      onProgress?.(++done / categories.length);
    }
  }));
  return { date: new Date(oldest).toISOString(), wh, categories, products: [...products.values()] };
}

/** Catálogo incluido en la propia web, para arrancar y para cuando Mercadona no responde. */
export async function bundledCatalog(): Promise<Catalog> {
  const res = await fetch('/catalog.json');
  if (!res.ok) throw new ApiError('No se ha podido cargar el catálogo.', res.status);
  return res.json();
}
