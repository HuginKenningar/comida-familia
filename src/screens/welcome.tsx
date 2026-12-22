import { useEffect, useRef, useState } from 'react';
import { useApp, useMeta } from '../components/app';
import { Icon } from '../components/icons';
import { Chip, Sheet } from '../components/ui';
import { ApiError, createFamily, familyExists, joinFamily } from '../lib/api';
import { setMeta } from '../lib/db';
import { today } from '../lib/dates';
import type { Change } from '../lib/state';
import { MemberList, PostalCode, ShareCode } from './settings';

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Algo ha fallado. Inténtalo otra vez.');

export function Welcome({ invite }: { invite?: string }) {
  const [exists, setExists] = useState<boolean>();
  const [code, setCode] = useState(invite ?? '');
  const [joining, setJoining] = useState(!!invite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tried = useRef(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); location.hash = '#/'; } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (invite && !tried.current) { tried.current = true; void run(() => joinFamily(invite)); }
    void familyExists().then(setExists).catch((e) => setError(message(e)));
  }, [invite]);

  return (
    <main className="welcome">
      <img src="/icon.svg" alt="" width="96" height="96" />
      <h1>Comida en familia</h1>
      <p className="lead">Quién come en casa, qué se cocina, qué queda en el congelador y qué falta por comprar.</p>
      {joining || exists ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => joinFamily(code)); }}>
          <label className="field"><span>Código de la familia</span><input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD-EFGH-JKMN" autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
          <button className="btn primary wide" disabled={busy || code.replace(/[^A-Za-z0-9]/g, '').length < 12}>{busy ? 'Entrando…' : 'Entrar'}</button>
          {!exists && !busy && <button type="button" className="btn ghost" onClick={() => setJoining(false)}>Volver</button>}
          {exists && <p className="note">Pide el código a quien creó la familia: está en Ajustes.</p>}
        </form>
      ) : (
        <div className="form">
          <button className="btn primary wide" disabled={busy || exists === undefined} onClick={() => void run(createFamily)}>{busy ? 'Creando…' : 'Crear nuestra familia'}</button>
          <button className="btn wide" onClick={() => setJoining(true)}>Tengo un código</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}

/** El código cambió en otro móvil: se escribe el nuevo sin salir, y lo que faltaba por enviar se conserva. */
export function NewCodeSheet({ invite, onClose }: { invite?: string; onClose: () => void }) {
  const { notify } = useApp();
  const [code, setCode] = useState(invite ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enter = async () => {
    setBusy(true); setError('');
    try { await joinFamily(code); notify('Listo, ya estás al día'); onClose(); } catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <Sheet title="Código nuevo de la familia" onClose={onClose}
      footer={<button className="btn primary wide" disabled={busy || code.replace(/[^A-Za-z0-9]/g, '').length !== 12} onClick={() => void enter()}>{busy ? 'Entrando…' : 'Entrar'}</button>}>
      <p>Alguien de casa lo ha cambiado. Pídeselo: está en sus Ajustes. No pierdes nada de lo que hayas apuntado aquí.</p>
      <label className="field"><span>Código</span><input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder="ABCD-EFGH-JKMN" autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
      {error && <p className="error" role="alert">{error}</p>}
    </Sheet>
  );
}

/** Lo que casi siempre hay en una cocina; el resto se deja sin marcar. */
const USUAL = new Set(['aceite', 'sal', 'pimienta', 'vinagre', 'pimenton', 'oregano', 'laurel', 'perejil', 'azucar']);

export function Onboarding() {
  const { state, commit } = useApp();
  const code = useMeta<string>('code');
  const [step, setStep] = useState(0);
  const staples = [...state.ingredients.values()].filter((i) => i.staple).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const [have, setHave] = useState(USUAL);
  const finish = () => {
    void commit(staples.filter((i) => have.has(i.id)).map((i): Change => ({
      kind: 'stock', id: `basico-${i.id}`, data: { ing: i.id, name: i.name, qty: 1, unit: i.unit, place: i.place, added: today() },
    })));
    setStep(3);
  };
  const done = () => setMeta('onboarding', false);
  const steps = [
    { title: '¿Quiénes sois?', next: 'Seguir', can: state.members.length > 0, go: () => setStep(1), body: <>
      <p>Añade a cada persona, qué come y qué días suele comer en casa.</p><MemberList /></> },
    { title: '¿Dónde compráis?', next: state.settings.warehouse ? 'Seguir' : 'Ahora no', can: true, go: () => setStep(2), body: <>
      <p>Con el código postal salen los productos y precios de Mercadona de vuestra zona.</p><PostalCode onDone={() => setStep(2)} /></> },
    { title: '¿Qué básicos tenéis?', next: 'Seguir', can: true, go: finish, body: <>
      <p>Marca lo que ya hay en la cocina y no aparecerá en la compra.</p>
      <div className="chips wrap">{staples.map((i) => <Chip key={i.id} on={have.has(i.id)} onClick={() => setHave((old) => { const n = new Set(old); if (!n.delete(i.id)) n.add(i.id); return n; })}>{i.name}</Chip>)}</div></> },
    { title: 'Invita a la familia', next: 'Empezar', can: true, go: () => void done(), body: code ? <ShareCode code={code} /> : null },
  ];
  const s = steps[step];
  return (
    <main className="welcome onboarding">
      <p className="note">Paso {step + 1} de {steps.length}</p>
      <h1>{s.title}</h1>
      <div className="onboarding-body">{s.body}</div>
      <div className="actions">
        {step > 0 && <button className="btn" onClick={() => setStep(step - 1)}><Icon name="izquierda" size={18} />Atrás</button>}
        <button className="btn primary grow" disabled={!s.can} onClick={s.go}>{s.next}</button>
      </div>
    </main>
  );
}
