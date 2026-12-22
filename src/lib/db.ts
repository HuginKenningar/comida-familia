import Dexie, { type EntityTable } from 'dexie';
import type { Change, Row } from './state';
import { KINDS, MAX_RECORD, type Catalog, type Kind, type Kinds } from './types';

export interface RecordRow {
  key: string;
  kind: Kind;
  id: string;
  /** null = borrado */
  data: unknown;
  updated: number;
  dirty: 0 | 1;
}
interface Meta { key: string; value: unknown }

export const db = new Dexie('comida-familia') as Dexie & {
  records: EntityTable<RecordRow, 'key'>;
  meta: EntityTable<Meta, 'key'>;
};
db.version(1).stores({ records: 'key, kind, dirty', meta: 'key' });

export const getMeta = async <T>(key: string) => (await db.meta.get(key))?.value as T | undefined;
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

const listeners = new Set<() => void>();
export const onLocalChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Guarda cambios en el móvil y avisa a la sincronización. */
export async function save(changes: Change[]) {
  if (!changes.length) return;
  await db.transaction('rw', db.records, async () => {
    const keys = changes.map((c) => `${c.kind}/${c.id}`);
    const current = await db.records.bulkGet(keys);
    await db.records.bulkPut(changes.map((c, i) => ({
      key: keys[i], kind: c.kind, id: c.id, data: c.data, dirty: 1 as const,
      // Siempre posterior a lo que ya había, aunque el reloj de este móvil vaya atrasado.
      updated: Math.max(Date.now(), (current[i]?.updated ?? 0) + 1),
    })));
  });
  listeners.forEach((fn) => fn());
}

export const liveRows = async (): Promise<Row[]> => (await db.records.toArray()).filter((r) => r.data !== null);
export const getRecord = async <K extends Kind>(kind: K, id: string) =>
  ((await db.records.get(`${kind}/${id}`))?.data ?? undefined) as Kinds[K] | undefined;

export const getCatalog = () => getMeta<Catalog>('catalog');
export const setCatalog = (c: Catalog) => setMeta('catalog', c);

export async function wipe() {
  await db.transaction('rw', db.records, db.meta, async () => { await db.records.clear(); await db.meta.clear(); });
}

/** Copia de seguridad en JSON. */
export async function exportBackup() {
  const rows = await liveRows();
  return JSON.stringify({ app: 'comida-familia', version: 1, date: new Date().toISOString(), rows: rows.map(({ kind, id, data }) => ({ kind, id, data })) });
}

export async function importBackup(text: string) {
  const backup = JSON.parse(text);
  if (backup?.app !== 'comida-familia' || !Array.isArray(backup.rows)) throw new Error('Ese archivo no es una copia de esta app.');
  // Un registro que el servidor no aceptase dejaría atascada la sincronización.
  const rows = (backup.rows as Row[]).filter((r) => KINDS.includes(r?.kind) && typeof r.id === 'string' && r.id && r.id.length < 200
    && r.data && typeof r.data === 'object' && JSON.stringify(r.data).length < MAX_RECORD);
  await save(rows.map((r) => ({ kind: r.kind, id: r.id, data: r.data }) as Change));
  return rows.length;
}
