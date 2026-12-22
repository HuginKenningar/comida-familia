import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { newId, useApp, useMeta } from '../components/app';
import { Icon } from '../components/icons';
import { Avatar, Chip, Sheet } from '../components/ui';
import { ApiError, changeCode, findWarehouse, lastSync, subscribeSync, syncNow, syncStatus } from '../lib/api';
import { exportBackup, importBackup, wipe } from '../lib/db';
import { DAYS } from '../lib/dates';
import { DIETS } from '../lib/diet';
import { count } from '../lib/text';
import type { Diet, Member, With } from '../lib/types';

const COLORS = ['#7a3a92', '#c2452d', '#1f7a4c', '#2467a6', '#a86400', '#b0357a', '#3f6f77', '#5a5f2a'];

export function MemberSheet({ member, onClose }: { member?: With<Member>; onClose: () => void }) {
  const { state, commit } = useApp();
  const [draft, setDraft] = useState<Member>(member ?? {
    name: '', color: COLORS[state.members.length % COLORS.length], diet: 'todo', days: Array(7).fill(true), order: state.members.length,
  });
  const set = (patch: Partial<Member>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <Sheet title={member ? member.name : 'Añadir persona'} onClose={onClose}
      footer={<button className="btn primary wide" disabled={!draft.name.trim()} onClick={() => {
        const { name, color, diet, days, order } = draft;
        void commit([{ kind: 'member', id: member?.id ?? newId(), data: { name: name.trim(), color, diet, days, order } }]); onClose();
      }}>Guardar</button>}>
      <div className="form">
        <div className="form-line"><Avatar member={draft} size={48} />
          <label className="field grow"><span>Nombre</span><input value={draft.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!member} autoComplete="off" /></label></div>
        <div className="colors" role="group" aria-label="Color">{COLORS.map((c, i) => <button key={c} style={{ background: c }} aria-label={`Color ${i + 1}`} aria-pressed={draft.color === c} onClick={() => set({ color: c })} />)}</div>
        <label className="field"><span>¿Qué come?</span>
          <select value={draft.diet} onChange={(e) => set({ diet: e.target.value as Diet })}>{Object.entries(DIETS).map(([id, d]) => <option key={id} value={id}>{d.name}</option>)}</select></label>
        <div className="field"><span>Días que suele comer en casa</span>
          <div className="week-days">{DAYS.map((d, i) => <button key={d} aria-label={d} aria-pressed={draft.days[i]} onClick={() => set({ days: draft.days.map((v, j) => (i === j ? !v : v)) })}>{'LMXJVSD'[i]}</button>)}</div></div>
      </div>
      {member && <button className="btn ghost danger" onClick={() => { void commit([{ kind: 'member', id: member.id, data: null }], `${member.name}, quitado de la familia`); onClose(); }}><Icon name="papelera" size={18} />Quitar de la familia</button>}
    </Sheet>
  );
}

export function MemberList() {
  const { state } = useApp();
  const [open, setOpen] = useState<With<Member> | 'nuevo'>();
  return (
    <>
      <div className="rows">
        {state.members.map((m) => (
          <button key={m.id} className="row" onClick={() => setOpen(m)}>
            <Avatar member={m} size={42} />
            <span className="row-main"><strong>{m.name}</strong><small>{DIETS[m.diet].name} · {m.days.every(Boolean) ? 'todos los días' : `${count(m.days.filter(Boolean).length, 'día')} por semana`}</small></span>
            <Icon name="derecha" size={18} />
          </button>
        ))}
      </div>
      <button className="btn wide" onClick={() => setOpen('nuevo')}><Icon name="mas" size={18} />Añadir persona</button>
      {open && <MemberSheet member={open === 'nuevo' ? undefined : open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

export function PostalCode({ onDone }: { onDone?: () => void }) {
  const { state, commit, notify, refreshCatalog } = useApp();
  const [code, setCode] = useState(state.settings.postalCode ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setBusy(true); setError('');
    try {
      const warehouse = await findWarehouse(code);
      await commit([{ kind: 'settings', id: 'main', data: { ...state.settings, postalCode: code, warehouse } }]);
      notify('Zona guardada. Actualizando precios…');
      void refreshCatalog(warehouse).then(() => notify('Precios de tu zona al día')).catch(() => notify('Mercadona no responde: se usan los precios guardados'));
      onDone?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se ha podido comprobar el código postal.');
    } finally { setBusy(false); }
  };
  return (
    <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label className="field grow"><span>Código postal</span><input inputMode="numeric" pattern="\d{5}" maxLength={5} value={code} autoComplete="postal-code"
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="28001" /></label>
      <button className="btn" disabled={busy || code.length !== 5}>{busy ? 'Buscando…' : 'Guardar'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

interface InstallEvent extends Event { prompt: () => Promise<void> }
let installEvent: InstallEvent | undefined;
const installListeners = new Set<() => void>();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as InstallEvent; installListeners.forEach((f) => f()); });
window.addEventListener('appinstalled', () => { installEvent = undefined; installListeners.forEach((f) => f()); });

export function Install() {
  const [, redraw] = useState(0);
  useEffect(() => { const f = () => redraw((n) => n + 1); installListeners.add(f); return () => { installListeners.delete(f); }; }, []);
  if (matchMedia('(display-mode: standalone)').matches) return <p className="note">La app ya está instalada en este dispositivo.</p>;
  if (installEvent) return <button className="btn wide" onClick={() => void installEvent!.prompt()}>Instalar en este dispositivo</button>;
  return <p className="note">En iPhone o iPad: abre la web en Safari, pulsa Compartir y elige «Añadir a pantalla de inicio». En Android: menú del navegador, «Instalar aplicación».</p>;
}

export function ShareCode({ code }: { code: string }) {
  const { notify } = useApp();
  const link = `${location.origin}/#/unirse/${code}`;
  const qr = useMemo(() => { const q = qrcode(0, 'M'); q.addData(link); q.make(); return q.createDataURL(6, 12); }, [link]);
  const share = async () => {
    if (navigator.share) { await navigator.share({ title: 'Comida en familia', text: 'Únete a nuestro planning de comidas:', url: link }).catch(() => undefined); return; }
    await navigator.clipboard.writeText(link);
    notify('Enlace copiado');
  };
  return (
    <div className="share">
      <img src={qr} alt="Código QR para unirse a la familia" width={168} height={168} />
      <div><p className="code">{code}</p><p className="note">Quien tenga este código ve y cambia todo. Compártelo solo con la familia y guárdalo: hace falta para entrar en otro móvil.</p>
        <button className="btn" onClick={() => void share()}><Icon name="compartir" size={18} />Enviar enlace</button></div>
    </div>
  );
}

function ChangeCode() {
  const { notify } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = async () => {
    setBusy(true); setError('');
    try { await changeCode(); setOpen(false); notify('Código cambiado. Pásaselo a la familia'); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'No se ha podido cambiar. Prueba otra vez.'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button className="btn ghost" onClick={() => { setError(''); setOpen(true); }}>Cambiar el código</button>
      {open && <Sheet title="¿Cambiar el código?" onClose={() => setOpen(false)}
        footer={<><button className="btn" onClick={() => setOpen(false)}>Dejarlo como está</button><button className="btn primary" onClick={() => void change()} disabled={busy}>{busy ? 'Cambiando…' : 'Cambiarlo'}</button></>}>
        <p>Hazlo si alguien de fuera puede tener el código o si habéis perdido un móvil. El actual dejará de valer en menos de un minuto.</p>
        <p>No se borra nada. En los demás móviles saldrá un aviso para escribir el nuevo.</p>
        {error && <p className="error" role="alert">{error}</p>}
      </Sheet>}
    </>
  );
}

function SyncInfo() {
  const { notify } = useApp();
  const last = useSyncExternalStore(subscribeSync, lastSync);
  const [busy, setBusy] = useState(false);
  const now = async () => {
    setBusy(true);
    await syncNow();
    setBusy(false);
    notify(syncStatus() === 'ok' ? 'Todo al día' : 'No se ha podido sincronizar. Tus cambios están a salvo aquí.');
  };
  return (
    <div className="split">
      <span><strong>Datos compartidos</strong><small>{last ? `Al día a las ${new Date(last).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Aún sin sincronizar'}</small></span>
      <button className="btn" onClick={() => void now()} disabled={busy}><Icon name="sincro" size={18} />{busy ? 'Sincronizando…' : 'Sincronizar'}</button>
    </div>
  );
}

export function SettingsScreen() {
  const { state, catalog, commit, notify, refreshCatalog } = useApp();
  const code = useMeta<string>('code');
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const hidden = [...state.hidden];

  const refresh = async () => {
    setError(''); setProgress(0);
    try { await refreshCatalog(state.settings.warehouse, setProgress); notify('Catálogo al día'); }
    catch (e) { setError(`${e instanceof ApiError ? e.message : 'No se ha podido actualizar.'} Se siguen usando los precios guardados.`); }
    finally { setProgress(undefined); }
  };
  const download = async () => {
    const url = URL.createObjectURL(new Blob([await exportBackup()], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `comida-familia-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const upload = async (f?: File) => {
    if (!f) return;
    try { notify(`Copia recuperada: ${count(await importBackup(await f.text()), 'dato')}`); } catch (e) { notify(e instanceof Error ? e.message : 'Ese archivo no sirve.'); }
    if (file.current) file.current.value = '';
  };

  return (
    <main className="screen narrow">
      <header className="top"><h1>Ajustes</h1></header>
      <section className="card"><h2>La familia</h2><MemberList /></section>
      {code && <section className="card"><h2>Entrar desde otro móvil</h2><ShareCode code={code} /><SyncInfo /><ChangeCode /></section>}
      <section className="card"><h2>Mercadona</h2>
        <PostalCode />
        <p className="note">{catalog.catalog.products.length.toLocaleString('es-ES')} productos con precios del {new Date(catalog.catalog.date).toLocaleDateString('es-ES')}
          {state.settings.warehouse && catalog.catalog.wh !== state.settings.warehouse ? ', de otra zona' : ''}.</p>
        <button className="btn wide" onClick={() => void refresh()} disabled={progress !== undefined}><Icon name="sincro" size={18} />{progress === undefined ? 'Actualizar catálogo' : `Actualizando… ${Math.round(progress * 100)} %`}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <section className="card"><h2>Instalar la app</h2><Install /></section>
      {hidden.length > 0 && <section className="card"><h2>Recetas quitadas</h2>
        <div className="chips wrap">{hidden.map((id) => <Chip key={id} on={false} onClick={() => void commit([{ kind: 'recipe', id, data: null }], 'Receta recuperada')}>Recuperar {state.recipeById.get(id)?.name}</Chip>)}</div></section>}
      <section className="card"><h2>Copia de seguridad</h2>
        <div className="actions"><button className="btn" onClick={() => void download()}>Descargar copia</button>
          <button className="btn" onClick={() => file.current?.click()}>Recuperar copia</button>
          <input ref={file} type="file" accept="application/json" hidden onChange={(e) => void upload(e.target.files?.[0])} /></div>
      </section>
      <button className="btn ghost danger" onClick={() => setLeaving(true)}>Salir en este dispositivo</button>
      {leaving && <Sheet title="¿Salir en este dispositivo?" onClose={() => setLeaving(false)}
        footer={<><button className="btn" onClick={() => setLeaving(false)}>Quedarme</button><button className="btn primary" onClick={() => void wipe().then(() => { location.hash = ''; location.reload(); })}>Salir</button></>}>
        <p>Se borran los datos de este dispositivo. Los de la familia siguen guardados y podrás volver a entrar con el código{code && <> <strong>{code}</strong></>}.</p></Sheet>}
    </main>
  );
}
