import { useMemo, useState } from 'react';
import { newId, useApp } from '../components/app';
import { Icon } from '../components/icons';
import { Avatar, KindTag, Segments, Sheet, Stepper, Tile } from '../components/ui';
import { cook, uncook } from '../lib/cook';
import { addDays, DAYS, daysBetween, longDate, monday, parse, shortDate, today, week, weekday } from '../lib/dates';
import { db } from '../lib/db';
import { accepts, conflicts, DIETS, dishKind, proposals, type Conflict, type Proposal } from '../lib/diet';
import { horizonEnd, setWeeks, useWeeks } from '../lib/horizon';
import { planNeeds, syncShopping, type Missing } from '../lib/needs';
import { attKey, dishesOn, dishPeople, eaters, isHome } from '../lib/state';
import { dishName, newDish, suggestWeek } from '../lib/suggest';
import { count, formatQty } from '../lib/text';
import type { Dish, Frozen, With } from '../lib/types';
import { RecipeBrowser, RecipeSheet } from './recipes';

const names = (list: { name: string }[]) => new Intl.ListFormat('es').format(list.map((m) => m.name));

export function WeekScreen() {
  const { state, catalog, commit } = useApp();
  const now = today();
  const [start, setStart] = useState(monday(now));
  const weeks = useWeeks();
  const dates = week(start);
  const past = dates.filter((d) => d < now);
  const upcoming = dates.filter((d) => d >= now);
  // Se reparte lo que hay desde hoy, no desde el lunes que se mira: los platos anteriores gastan antes.
  const needs = useMemo(() => planNeeds(state, now, dates[6]), [state, now, start]);
  const empty = upcoming.filter((d) => !dishesOn(state, d).length && eaters(state, d).length);
  const [picking, setPicking] = useState<string>();
  const [open, setOpen] = useState<string>();
  const [conflict, setConflict] = useState<Conflict>();
  const dish = open ? state.dishes.find((d) => d.id === open) : undefined;

  const fill = () => {
    const changes = suggestWeek(state, upcoming, newId);
    void commit(changes, changes.length ? 'Semana rellenada. Cambia lo que no os apetezca.' : 'No hay más recetas que encajen esta semana');
  };
  // Solo se compra para esta semana y la siguiente; más lejos se planifica sin comprar.
  const offset = daysBetween(monday(now), start) / 7;
  const target = Math.max(weeks, offset + 1);
  const toList = useMemo(() => (target <= 2 ? syncShopping(state, catalog, now, horizonEnd(target)) : []), [state, catalog, now, target]);
  const toBuy = toList.filter((c) => c.data !== null).length;
  const addToList = () => {
    if (target > weeks) setWeeks(target);
    void commit(toList, 'Lista de la compra al día');
  };

  const card = (d: string) => <DayCard key={d} date={d} missing={needs.byDish} onPick={() => setPicking(d)} onOpen={setOpen} onConflict={setConflict} />;
  return (
    <main className="screen">
      <header className="top">
        <h1>{offset === 0 ? 'Esta semana' : offset === 1 ? 'La semana que viene' : 'Semana'}</h1>
        <div className="week-nav">
          <button className="icon-btn" aria-label="Semana anterior" onClick={() => setStart(addDays(start, -7))}><Icon name="izquierda" /></button>
          <button className="week-label" onClick={() => setStart(monday(now))} aria-label="Volver a esta semana">{shortDate(start)} – {shortDate(dates[6])}</button>
          <button className="icon-btn" aria-label="Semana siguiente" onClick={() => setStart(addDays(start, 7))}><Icon name="derecha" /></button>
        </div>
      </header>

      {(empty.length > 0 || toBuy > 0) && (
        <div className="week-actions">
          {empty.length > 0 && <button className="btn" onClick={fill}><Icon name="varita" size={18} />Rellenar {count(empty.length, 'día')}</button>}
          {toBuy > 0 && <button className="btn primary" onClick={addToList}><Icon name="compra" size={18} />Apuntar lo que falta ({toBuy})</button>}
        </div>
      )}
      {!state.members.length && <a className="notice" href="#/ajustes">Añade a la familia en Ajustes para saber quién come en casa.</a>}
      {past.length > 0 && upcoming.length > 0
        ? <details className="past"><summary>Días pasados ({past.length})</summary><div className="days">{past.map(card)}</div></details>
        : past.length > 0 && <div className="days">{past.map(card)}</div>}
      <div className="days">{upcoming.map(card)}</div>

      {picking && <PickSheet date={picking} onClose={() => setPicking(undefined)} />}
      {dish && <DishSheet dish={dish} missing={needs.byDish.get(dish.id) ?? []} onClose={() => setOpen(undefined)} />}
      {conflict && <ConflictSheet conflict={conflict} onClose={() => setConflict(undefined)} />}
    </main>
  );
}

function DayCard({ date, missing, onPick, onOpen, onConflict }: {
  date: string; missing: Map<string, Missing[]>; onPick: () => void; onOpen: (id: string) => void; onConflict: (c: Conflict) => void;
}) {
  const { state, commit } = useApp();
  const isToday = date === today();
  const home = eaters(state, date);
  const guests = state.guests.get(date) ?? 0;
  const dishes = dishesOn(state, date);
  const problems = date >= today() ? conflicts(state, date) : [];
  const [editing, setEditing] = useState(false);
  const listed = (lack: Missing[]) => lack.every((m) => state.shop.some((s) => !s.bought && s.ing === m.ing));
  return (
    <section className={`day${isToday ? ' today' : ''}`} aria-label={longDate(date)}>
      <header>
        <div className="day-date"><span>{isToday ? 'Hoy' : DAYS[weekday(date)]}</span><b>{parse(date).getDate()}</b></div>
        <div className="who">
          <div className="avatars">
            {state.members.map((m) => {
              const here = isHome(state, date, m);
              return (
                <button key={m.id} aria-pressed={here} aria-label={`${m.name}: ${here ? 'come en casa' : 'no come en casa'}`} title={m.name}
                  onClick={() => void commit([{ kind: 'att', id: attKey(date, m.id), data: { home: !here } }])}><Avatar member={m} off={!here} /></button>
              );
            })}
            <button className={`guests${guests ? ' on' : ''}`} aria-label="Invitados" onClick={() => setEditing(!editing)}>+{guests || ''}</button>
          </div>
          <small>{home.length + guests === 0 ? 'Nadie come en casa' : `${home.length + guests === 1 ? 'Come' : 'Comen'} ${home.length + guests} en casa`}</small>
        </div>
      </header>
      {editing && <div className="split guest-row"><span>Invitados</span>
        <Stepper label="invitados" value={guests} max={20} onChange={(n) => void commit([{ kind: 'day', id: date, data: { guests: n } }])} /></div>}
      {dishes.map((d) => {
        const lack = missing.get(d.id) ?? [];
        const portions = d.frozenId ? state.frozen.find((f) => f.id === d.frozenId)?.portions ?? 0 : 0;
        const minutes = d.recipeId && !d.frozenId ? state.recipeById.get(d.recipeId)?.minutes : undefined;
        return (
          <button key={d.id} className={`dish${d.cooked ? ' cooked' : ''}`} onClick={() => onOpen(d.id)}>
            <Tile emoji={d.emoji} size={46} />
            <span className="row-main">
              <strong>{d.name}</strong>
              <span className="meta">
                {d.forMembers && <span className="tag own">Para {names(state.members.filter((m) => d.forMembers!.includes(m.id)))}</span>}
                {d.variant && <span className="tag vegano">Versión sin carne</span>}
                {minutes && <span className="time"><Icon name="reloj" size={15} />{minutes} min</span>}
                {d.frozenId && <span className="tag ice">Del congelador</span>}
              </span>
              {d.cooked ? <small className="good">Hecho</small>
                : d.frozenId ? portions < dishPeople(state, d) && <small className="bad">Solo {portions === 1 ? 'queda 1 ración' : `quedan ${portions} raciones`}</small>
                  : d.recipeId && date >= today() && <small className={!lack.length ? 'good' : listed(lack) ? '' : 'bad'}>
                    {!lack.length ? 'Tienes todo' : listed(lack) ? 'Lo que falta está en la compra' : `${lack.length === 1 ? 'Falta' : 'Faltan'} ${count(lack.length, 'ingrediente')}`}</small>}
            </span>
          </button>
        );
      })}
      {problems.map((c) => (
        <div key={c.dish.id} className="conflict">
          <Icon name="aviso" size={20} />
          <p>{c.members.map((m) => `${m.name} ${DIETS[m.diet].no}`).join('. ')}.</p>
          <button className="btn small" onClick={() => onConflict(c)}>Buscar alternativa</button>
        </div>
      ))}
      <button className={dishes.length ? 'add-more' : 'add-first'} onClick={onPick}><Icon name="mas" size={18} />{dishes.length ? 'Otro plato' : 'Elegir comida'}</button>
    </section>
  );
}

function PickSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const { state, commit } = useApp();
  const [tab, setTab] = useState<'recetas' | 'congelado' | 'texto'>('recetas');
  const [text, setText] = useState('');
  const add = (dish: Dish) => { void commit([{ kind: 'dish', id: newId(), data: dish }]); onClose(); };
  return (
    <Sheet title={<span className="cap">{longDate(date)}</span>} onClose={onClose} tall>
      <Segments label="Qué vais a comer" value={tab} onChange={setTab}
        options={[{ id: 'recetas', name: 'Recetas' }, { id: 'congelado', name: `Congelado (${state.frozen.length})` }, { id: 'texto', name: 'Otra cosa' }]} />
      {tab === 'recetas' && <RecipeBrowser people={Math.max(1, eaters(state, date).length)} onPick={(r) => add(newDish(date, r))} />}
      {tab === 'congelado' && (state.frozen.length
        ? <div className="rows">{state.frozen.map((f) => <FrozenRow key={f.id} box={f} onClick={() => add(frozenDish(date, f))} />)}</div>
        : <p className="note">No hay nada preparado en el congelador. Al marcar un plato como hecho puedes guardar las raciones que sobren.</p>)}
      {tab === 'texto' && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) add({ date, name: text.trim(), emoji: '🍽️', order: Date.now() }); }}>
          <label className="field"><span>¿Qué vais a comer?</span><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Sobras, pedir pizza, comer fuera…" autoFocus /></label>
          <button className="btn primary" disabled={!text.trim()}>Añadir</button>
        </form>
      )}
    </Sheet>
  );
}

const frozenDish = (date: string, f: With<Frozen>, more: Partial<Dish> = {}): Dish => ({
  date, frozenId: f.id, name: f.name, emoji: f.emoji, order: Date.now(), ...(f.recipeId && { recipeId: f.recipeId }), ...more,
});

const FrozenRow = ({ box, onClick }: { box: With<Frozen>; onClick: () => void }) => (
  <button className="row" onClick={onClick}>
    <Tile emoji={box.emoji} /><span className="row-main"><strong>{box.name}</strong><small>{count(box.portions, 'ración', 'raciones')} · {shortDate(box.date)}</small></span><KindTag kind={box.kind} />
  </button>
);

function DishSheet({ dish, missing, onClose }: { dish: With<Dish>; missing: Missing[]; onClose: () => void }) {
  const { state, commit } = useApp();
  const recipe = dish.recipeId && !dish.frozenId ? state.recipeById.get(dish.recipeId) : undefined;
  const people = dishPeople(state, dish);
  const [view, setView] = useState<'receta' | 'hecho'>();
  const [left, setLeft] = useState(dish.extra ?? 0);
  const { id, ...data } = dish;
  const update = (patch: Partial<Dish>, message?: string) => void commit([{ kind: 'dish', id, data: { ...data, ...patch } }], message);
  const kind = dishKind(state, dish);
  const own = !!dish.forMembers;

  const finish = () => { void commit(cook(state, dish, left, today()), left ? `Hecho. ${count(left, 'ración', 'raciones')} al congelador` : 'Hecho. Despensa actualizada'); onClose(); };
  const undo = async () => {
    const rows = new Map((await db.records.bulkGet([...(dish.used ?? []).map((u) => `stock/${u.stockId}`), `frozen/${dish.frozenId}`])).flatMap((r) => (r?.data ? [[r.key, r.data]] : [])));
    void commit(uncook(dish, (k, key) => rows.get(`${k}/${key}`) as never), 'Marcado como pendiente');
  };

  if (view === 'receta' && recipe) return <RecipeSheet recipe={recipe} people={people + (dish.extra ?? 0)} variant={dish.variant} onClose={() => setView(undefined)} />;
  return (
    <Sheet title={dish.name} onClose={onClose}
      footer={dish.cooked
        ? <button className="btn wide" onClick={undo}><Icon name="deshacer" size={18} />Marcar como pendiente</button>
        : <button className="btn primary wide" onClick={() => (recipe ? setView('hecho') : finish())}><Icon name="ok" size={20} />{dish.frozenId ? 'Ya lo hemos comido' : 'Ya está hecho'}</button>}>
      <p className="meta big"><span className="cap">{longDate(dish.date)}</span> · {count(people, 'persona')}{(recipe || dish.frozenId) && <KindTag kind={kind} />}</p>
      {!dish.cooked && missing.length > 0 && (
        <p className="missing"><strong>Falta:</strong> {missing.map((m) => {
          const i = state.ingredients.get(m.ing);
          return i ? `${i.name.toLowerCase()}${i.staple ? '' : ` ${formatQty(m.qty, i)}`}` : '';
        }).filter(Boolean).join(', ')}.</p>
      )}
      {recipe && <button className="btn wide" onClick={() => setView('receta')}><Icon name="recetas" size={18} />Ver la receta</button>}
      {recipe && !dish.cooked && (
        <div className="split"><span><strong>Hacer de más</strong><small>Raciones extra para congelar</small></span>
          <Stepper label="raciones de más" value={dish.extra ?? 0} max={20} onChange={(extra) => { setLeft(extra); update({ extra }); }} /></div>
      )}
      {recipe?.variant && !dish.cooked && (
        <label className="switch-row"><span><strong>Versión sin carne</strong>{dish.variant && <small>{recipe.variant.note}</small>}</span>
          <input type="checkbox" role="switch" checked={!!dish.variant} onChange={(e) => update({ variant: e.target.checked, name: dishName(recipe, e.target.checked) })} /></label>
      )}
      {!dish.cooked && state.members.length > 1 && (
        <div className="field"><span>¿Quién come este plato?</span>
          <div className="chips wrap">
            <button className={`chip${own ? '' : ' on'}`} aria-pressed={!own} onClick={() => update({ forMembers: undefined })}>Todos</button>
            {state.members.map((m) => {
              const on = !!dish.forMembers?.includes(m.id);
              return <button key={m.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => {
                const next = on ? dish.forMembers!.filter((x) => x !== m.id) : [...(dish.forMembers ?? []), m.id];
                update({ forMembers: next.length ? next : undefined });
              }}>Solo {m.name}</button>;
            })}
          </div></div>
      )}
      {!dish.cooked && (
        <label className="field"><span>Pasarlo a otro día</span>
          <select value={dish.date} onChange={(e) => { update({ date: e.target.value }, `Movido al ${longDate(e.target.value)}`); onClose(); }}>
            {[...new Set([dish.date, ...Array.from({ length: 14 }, (_, i) => addDays(today(), i))])].sort().map((d) => <option key={d} value={d}>{longDate(d)}</option>)}
          </select></label>
      )}
      <button className="btn ghost danger" onClick={() => { void commit([{ kind: 'dish', id, data: null }], `${dish.name}, fuera del planning`); onClose(); }}>
        <Icon name="papelera" size={18} />Quitar del planning</button>
      {view === 'hecho' && (
        <Sheet title="¿Ha sobrado algo?" onClose={() => setView(undefined)}
          footer={<button className="btn primary wide" onClick={finish}>{left ? 'Guardar en el congelador' : 'No, nada'}</button>}>
          <p>Descontaremos los ingredientes de la despensa. Si habéis congelado raciones, dilo aquí:</p>
          <div className="split"><strong>Raciones al congelador</strong><Stepper label="raciones al congelador" value={left} max={30} onChange={setLeft} /></div>
        </Sheet>
      )}
    </Sheet>
  );
}

function ConflictSheet({ conflict, onClose }: { conflict: Conflict; onClose: () => void }) {
  const { state, commit } = useApp();
  const { dish, members } = conflict;
  const list = useMemo(() => proposals(state, conflict), [state, conflict]);
  const [browsing, setBrowsing] = useState(false);
  const own = { forMembers: members.map((m) => m.id) };
  const choose = (data: Dish) => { void commit([{ kind: 'dish', id: newId(), data }], `${data.name}, para ${names(members)}`); onClose(); };
  const pick = (p: Proposal) => choose(p.type === 'congelado' ? frozenDish(dish.date, p.frozen, own) : newDish(dish.date, p.recipe, { ...own, ...(p.type === 'variante' && { variant: true }) }));
  // Si cabe para todos, también se puede cambiar el plato entero a la versión sin carne.
  const forAll = list[0]?.type === 'variante' && eaters(state, dish.date).every((m) => accepts(m.diet, dishKind(state, { ...dish, variant: true })));
  return (
    <Sheet title={`Alternativa para ${names(members)}`} onClose={onClose} tall={browsing}>
      {browsing ? <RecipeBrowser people={members.length} onPick={(r) => choose(newDish(dish.date, r, own))} /> : <>
        <p className="note">El resto comerá {dish.name.toLowerCase()}.</p>
        <div className="rows">
          {list.map((p) => {
            const key = p.type === 'congelado' ? p.frozen.id : p.recipe.id + p.type;
            if (p.type === 'congelado') return <FrozenRow key={key} box={p.frozen} onClick={() => pick(p)} />;
            return (
              <button key={key} className="row" onClick={() => pick(p)}>
                <Tile emoji={p.recipe.emoji} />
                <span className="row-main"><strong>{p.type === 'variante' ? p.recipe.variant!.name : p.recipe.name}</strong>
                  <small>{p.type === 'variante' ? `Misma receta, sin carne. ${p.recipe.variant!.note}` : `${p.recipe.minutes} min · ${p.missing ? `${p.missing === 1 ? 'falta' : 'faltan'} ${count(p.missing, 'ingrediente')}` : 'tienes todo'}`}</small></span>
              </button>
            );
          })}
        </div>
        <div className="actions">
          {forAll && <button className="btn ghost" onClick={() => { const { id, ...data } = dish; void commit([{ kind: 'dish', id, data: { ...data, variant: true, name: dishName(state.recipeById.get(dish.recipeId!)!, true) } }], 'Todos comerán la versión sin carne'); onClose(); }}>Sin carne para todos</button>}
          <button className="btn ghost" onClick={() => setBrowsing(true)}>Ver todas las recetas</button>
        </div>
      </>}
    </Sheet>
  );
}

