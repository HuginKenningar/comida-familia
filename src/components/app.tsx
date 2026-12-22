import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { bundledCatalog, downloadCatalog, startSync } from '../lib/api';
import { db, getCatalog, getMeta, getRecord, liveRows, save, setCatalog, setMeta } from '../lib/db';
import { CatalogIndex } from '../lib/mercadona';
import { buildState, type Change, type State } from '../lib/state';

interface Toast { text: string; undo?: () => void }
interface App {
  state: State;
  catalog: CatalogIndex;
  /** Guarda cambios. Con mensaje, avisa y ofrece deshacer. */
  commit: (changes: Change[], message?: string) => Promise<void>;
  notify: (text: string) => void;
  /** Descarga el catálogo del almacén de la familia; lanza un error si no se puede. */
  refreshCatalog: (warehouse?: string, onProgress?: (r: number) => void) => Promise<void>;
}

const Context = createContext<App | null>(null);
export const useApp = () => useContext(Context)!;
export const newId = () => crypto.randomUUID();

const WEEK = 7 * 864e5;
const DAY = 864e5;

export function AppProvider({ children }: { children: ReactNode }) {
  const rows = useLiveQuery(liveRows);
  const state = useMemo(() => rows && buildState(rows), [rows]);
  const [catalog, setIndex] = useState<CatalogIndex>();
  const [failed, setFailed] = useState(false);
  const [toast, setToast] = useState<Toast>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const area = useRef<HTMLDivElement>(null);
  // Como popover, el aviso se ve también por encima de un panel abierto.
  useEffect(() => {
    // Los móviles antiguos no lo tienen: allí el aviso sale como un elemento normal.
    if (!area.current?.showPopover) return;
    if (area.current.matches(':popover-open')) area.current.hidePopover();
    if (toast) area.current.showPopover();
  }, [toast]);

  const show = useCallback((t: Toast) => {
    setToast(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(undefined), t.undo ? 6000 : 3000);
  }, []);
  const notify = useCallback((text: string) => show({ text }), [show]);

  const commit = useCallback(async (changes: Change[], message?: string) => {
    try {
      if (!message) return await save(changes);
      const before = await Promise.all(changes.map(async (c) => ({ ...c, data: (await getRecord(c.kind, c.id)) ?? null }) as Change));
      await save(changes);
      show({ text: message, undo: () => { void save(before); setToast(undefined); } });
    } catch (e) {
      console.error(e);
      show({ text: 'No se ha podido guardar. Cierra la app del todo, ábrela y repítelo.' });
    }
  }, [show]);

  const refreshCatalog = useCallback(async (warehouse?: string, onProgress?: (r: number) => void) => {
    const fresh = await downloadCatalog(warehouse ?? 'mad3', onProgress);
    await setCatalog(fresh);
    setIndex(new CatalogIndex(fresh));
  }, []);

  useEffect(() => startSync(), []);
  useEffect(() => {
    void getCatalog().then((c) => c ?? bundledCatalog()).then((c) => setIndex(new CatalogIndex(c))).catch(() => setFailed(true));
  }, []);

  // Actualiza los precios una vez por semana; si Mercadona falla, lo reintenta al día siguiente.
  const warehouse = state?.settings.warehouse;
  useEffect(() => {
    if (!catalog || !warehouse || !navigator.onLine) return;
    const old = catalog.catalog.wh !== warehouse || Date.now() - Date.parse(catalog.catalog.date) > WEEK;
    if (!old) return;
    void (async () => {
      const tried = (await getMeta<number>('catalogTried')) ?? 0;
      if (Date.now() - tried < DAY) return;
      await setMeta('catalogTried', Date.now());
      await refreshCatalog(warehouse).catch(() => undefined);
    })();
  }, [catalog, warehouse, refreshCatalog]);

  if (failed) {
    return <main className="splash"><p>No se ha podido cargar la app. Comprueba la conexión.</p>
      <button className="btn primary" onClick={() => location.reload()}>Reintentar</button></main>;
  }
  if (!state || !catalog) return <main className="splash" aria-busy="true"><img src="/icon.svg" alt="" width="88" height="88" /></main>;
  return (
    <Context.Provider value={{ state, catalog, commit, notify, refreshCatalog }}>
      {children}
      <div className="toast-area" role="status" aria-live="polite" popover="manual" ref={area}>
        {toast && <div className="toast"><span>{toast.text}</span>{toast.undo && <button onClick={toast.undo}>Deshacer</button>}</div>}
      </div>
    </Context.Provider>
  );
}

export const useMeta = <T,>(key: string) => useLiveQuery(async () => (await db.meta.get(key))?.value as T | undefined, [key]);

export function useHash() {
  const read = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [hash, set] = useState(read);
  useEffect(() => {
    const fn = () => set(read());
    window.addEventListener('hashchange', fn);
    return () => window.removeEventListener('hashchange', fn);
  }, []);
  return hash;
}
