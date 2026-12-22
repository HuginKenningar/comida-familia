import { useLiveQuery } from 'dexie-react-hooks';
import { useState, useSyncExternalStore } from 'react';
import { useApp, useHash } from './components/app';
import { Icon, type IconName } from './components/icons';
import { subscribeSync, sync, syncStatus } from './lib/api';
import { getMeta } from './lib/db';
import { PantryScreen } from './screens/pantry';
import { RecipesScreen } from './screens/recipes';
import { SettingsScreen } from './screens/settings';
import { ShoppingScreen } from './screens/shopping';
import { WeekScreen } from './screens/week';
import { NewCodeSheet, Onboarding, Welcome } from './screens/welcome';

const TABS: { id: string; name: string; icon: IconName }[] = [
  { id: 'semana', name: 'Semana', icon: 'semana' },
  { id: 'recetas', name: 'Recetas', icon: 'recetas' },
  { id: 'compra', name: 'Compra', icon: 'compra' },
  { id: 'despensa', name: 'Despensa', icon: 'despensa' },
];

const STATUS = {
  ok: '', sincronizando: '', 'sin-conexion': 'Sin conexión. Lo que cambies se enviará después.',
  error: 'No se puede sincronizar ahora. Tus cambios están a salvo en este dispositivo.',
  codigo: 'El código de la familia ha cambiado. Toca aquí para escribir el nuevo.',
  limite: 'Hoy se ha llegado al límite gratuito. Tus cambios están a salvo aquí y se enviarán mañana.',
};

export function App() {
  const hash = useHash();
  const { state } = useApp();
  const session = useLiveQuery(async () => ({ code: await getMeta<string>('code'), onboarding: await getMeta<boolean>('onboarding') }));
  const status = useSyncExternalStore(subscribeSync, syncStatus);
  const [asking, setAsking] = useState(false);
  const invite = hash.startsWith('unirse/') ? hash.slice(7) : undefined;
  if (!session) return <main className="splash" aria-busy="true" />;
  if (!session.code) return <Welcome invite={invite} />;
  if (session.onboarding) return <Onboarding />;

  const tab = TABS.some((t) => t.id === hash) || hash === 'ajustes' ? hash : 'semana';
  const waiting = state.shop.filter((s) => !s.bought).length;
  return (
    <div className="layout">
      <nav className="nav" aria-label="Principal">
        {TABS.map((t) => (
          <a key={t.id} href={`#/${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>
            <span className="nav-icon"><Icon name={t.icon} size={24} />{t.id === 'compra' && waiting > 0 && <b>{waiting}</b>}</span>{t.name}
          </a>
        ))}
        <a href="#/ajustes" aria-current={tab === 'ajustes' ? 'page' : undefined}><span className="nav-icon"><Icon name="ajustes" size={24} /></span>Ajustes</a>
      </nav>
      <div className="content">
        {STATUS[status] && <button className="status" onClick={() => (status === 'codigo' ? setAsking(true) : void sync())}>{STATUS[status]}</button>}
        {status === 'codigo' && (asking || invite) && <NewCodeSheet invite={invite} onClose={() => { setAsking(false); if (invite) location.hash = '#/'; }} />}
        {tab === 'semana' && <WeekScreen />}
        {tab === 'recetas' && <RecipesScreen />}
        {tab === 'compra' && <ShoppingScreen />}
        {tab === 'despensa' && <PantryScreen />}
        {tab === 'ajustes' && <SettingsScreen />}
      </div>
    </div>
  );
}
