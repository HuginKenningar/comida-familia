import { db, getMeta, onLocalChange, setMeta, type RecordRow } from './db';
import type { Catalog, CatalogCategory, Kind, Product } from './types';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}, code?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      ...init, headers: { 'content-type': 'application/json', 'x-family-code': code ?? (await getMeta<string>('code')) ?? '' },
    });
  } catch {
    throw new ApiError('No hay conexión.', 0);
  }
  const body = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new ApiError(body?.error ?? 'El servidor no responde. ¿Están desplegadas las Functions?', res.status);
  return body;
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
  await call('family', { method: 'PUT' }, code);
  await setMeta('code', code.trim().toUpperCase());
  await sync();
}

// ───────────── Sincronización ─────────────
export type SyncStatus = 'ok' | 'sincronizando' | 'sin-conexion' | 'error' | 'codigo';
let status: SyncStatus = 'ok';
const watchers = new Set<() => void>();
export const subscribeSync = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };
export const syncStatus = () => status;
const setStatus = (s: SyncStatus) => { if (s !== status) { status = s; watchers.forEach((fn) => fn()); } };

interface Wire { k: Kind; i: string; d: string | null; u: number }
const BATCH = 200;
let running: Promise<void> | undefined;
let again = false;

/** Envía lo pendiente y recibe lo nuevo. Si ya hay una en marcha, se repite al terminar. */
export function sync(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await round(); } while (again);
      setStatus('ok');
    } catch (e) {
      const code = e instanceof ApiError ? e.status : -1;
      setStatus(code === 0 ? 'sin-conexion' : code === 401 ? 'codigo' : 'error');
      if (code === -1) console.error(e);
    } finally { running = undefined; }
  })();
  return running;
}

async function round() {
  if (!(await getMeta('code'))) return;
  for (;;) {
    const dirty = await db.records.where('dirty').equals(1).limit(BATCH).toArray();
    if (dirty.length) setStatus('sincronizando');
    const since = (await getMeta<number>('rev')) ?? 0;
    const res = await call<{ rev: number; changes: Wire[] }>('sync', {
      method: 'POST',
      body: JSON.stringify({
        since, changes: dirty.map((r): Wire => ({ k: r.kind, i: r.id, d: r.data === null ? null : JSON.stringify(r.data), u: r.updated })),
      }),
    });
    await db.transaction('rw', db.records, db.meta, async () => {
      const sent = await db.records.bulkGet(dirty.map((r) => r.key));
      // Lo que se haya vuelto a cambiar mientras tanto sigue pendiente.
      await db.records.bulkPut(sent.flatMap((r, i) => (r && r.updated === dirty[i].updated ? [{ ...r, dirty: 0 as const }] : [])));
      const keys = res.changes.map((c) => `${c.k}/${c.i}`);
      const local = await db.records.bulkGet(keys);
      const rows = res.changes.flatMap((c, i): RecordRow[] => (local[i]?.dirty && local[i]!.updated > c.u ? [] : [{
        key: keys[i], kind: c.k, id: c.i, data: c.d === null ? null : JSON.parse(c.d), updated: c.u, dirty: 0,
      }]));
      await db.records.bulkPut(rows);
      await db.meta.put({ key: 'rev', value: res.rev });
    });
    if (dirty.length < BATCH) return;
  }
}

/** Sincroniza al cambiar algo, al volver a la app, al recuperar la red y cada 20 segundos si está a la vista. */
export function startSync() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(timer); timer = setTimeout(sync, 400); };
  const visible = () => { if (document.visibilityState === 'visible') void sync(); };
  const stop = onLocalChange(soon);
  const interval = setInterval(visible, 20_000);
  document.addEventListener('visibilitychange', visible);
  window.addEventListener('online', visible);
  void sync();
  return () => {
    stop(); clearTimeout(timer); clearInterval(interval);
    document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible);
  };
}

// ───────────── Catálogo de Mercadona ─────────────
export const findWarehouse = async (postalCode: string) =>
  (await call<{ warehouse: string }>(`mercadona/warehouse/${postalCode}`)).warehouse;

/** Descarga el catálogo entero del almacén de la familia. Si algo falla no se cambia el que hay. */
export async function downloadCatalog(wh: string, onProgress?: (ratio: number) => void): Promise<Catalog> {
  const { data: categories } = await call<{ data: CatalogCategory[] }>('mercadona/categories');
  const products = new Map<string, Product>();
  let oldest = Date.now();
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < categories.length) {
      const category = categories[next++];
      const res = await call<{ fetched: number; data: Product[] }>(`mercadona/categories/${category.id}?wh=${wh}`)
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
