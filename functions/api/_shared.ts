export interface Env { DB: D1Database }

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export const fail = (error: string, status: number) => json({ error }, status);

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** El código se compara sin guiones, espacios ni mayúsculas. */
export const cleanCode = (code: string | null) => (code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

let ready = false;
/**
 * Crea las tablas la primera vez, para no tener que ejecutar migraciones a mano.
 * No se comparte la promesa entre peticiones: si se cortase la primera, las demás se quedarían esperándola.
 */
export async function prepare(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS family (id INTEGER PRIMARY KEY CHECK (id = 1), code_hash TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT, updated INTEGER NOT NULL, rev INTEGER NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID`),
    db.prepare('CREATE INDEX IF NOT EXISTS records_rev ON records (rev)'),
    db.prepare('CREATE TABLE IF NOT EXISTS catalog_cache (key TEXT PRIMARY KEY, body TEXT NOT NULL, fetched INTEGER NOT NULL)'),
  ]);
  ready = true;
}

/** Código de la petición, o nada si no tiene la forma de uno: así se rechaza sin tocar la base de datos. */
export function codeFrom(value: string | null | undefined) {
  const code = cleanCode(value ?? null);
  return code.length === 12 ? code : undefined;
}

/** Huella del código que vale. Se recuerda un rato para no leerla en cada petición. */
let known: { hash: string; until: number } | undefined;
export const remember = (hash: string) => { known = { hash, until: Date.now() + 30_000 }; };

export async function isFamily(code: string, env: Env) {
  const hash = await sha256(code);
  if (known?.hash === hash && Date.now() < known.until) return true;
  // Si no coincide se vuelve a leer: puede que otro móvil acabe de cambiar el código.
  const row = await env.DB.prepare('SELECT 1 AS ok FROM family WHERE id = 1 AND code_hash = ?').bind(hash).first();
  if (row) remember(hash);
  return row !== null;
}
