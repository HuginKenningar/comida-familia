import { useMemo, useState } from 'react';
import { newId, useApp } from '../components/app';
import { Icon } from '../components/icons';
import { Chip, Empty, KindTag, SearchBox, Segments, Sheet, Stepper, Thumb, Tile } from '../components/ui';
import { daysBetween, shortDate, today } from '../lib/dates';
import { kindOf } from '../lib/diet';
import { packSize } from '../lib/mercadona';
import { coverage, pantry } from '../lib/needs';
import { setStockTotal } from '../lib/purchase';
import type { Change } from '../lib/state';
import { count, formatQty, matches } from '../lib/text';
import type { DishKind, Frozen, Ingredient, Place, Recipe, Stock, With } from '../lib/types';
import { IngredientPicker } from './products';
import { RecipeSheet } from './recipes';

type Tab = 'preparado' | 'ingredientes' | 'cocinar';
const PLACES: { id: Place; name: string }[] = [{ id: 'nevera', name: 'Nevera' }, { id: 'congelador', name: 'Congelador' }, { id: 'despensa', name: 'Despensa' }];
interface Group { key: string; name: string; ing?: Ingredient; entries: With<Stock>[]; total: number; expires?: string }

export function PantryScreen() {
  const { state } = useApp();
  const [tab, setTab] = useState<Tab>('ingredientes');
  return (
    <main className="screen">
      <header className="top"><h1>Despensa</h1></header>
      <Segments label="Ver" value={tab} onChange={setTab} options={[
        { id: 'ingredientes', name: 'Ingredientes' }, { id: 'preparado', name: `Preparado (${state.frozen.length})` }, { id: 'cocinar', name: '¿Qué cocino?' }]} />
      {tab === 'preparado' && <Prepared />}
      {tab === 'ingredientes' && <Ingredients />}
      {tab === 'cocinar' && <CanCook />}
    </main>
  );
}

export const age = (date: string) => {
  const n = daysBetween(date, today());
  if (n <= 0) return 'hoy';
  if (n < 14) return `hace ${count(n, 'día')}`;
  return n < 60 ? `hace ${Math.round(n / 7)} semanas` : `hace ${Math.round(n / 30)} meses`;
};

function Prepared() {
  const { state, commit } = useApp();
  const [editing, setEditing] = useState<With<Frozen> | 'nuevo'>();
  return (
    <>
      {!state.frozen.length && <Empty icon="copo" title="No hay nada preparado"><p>Al marcar un plato como hecho, guarda aquí las raciones que sobren. También puedes apuntar lo que ya tengas congelado.</p></Empty>}
      <div className="rows">
        {state.frozen.map((box) => {
          const { id, ...data } = box;
          return (
            <div key={id} className="row static">
              <button className="shop-item" onClick={() => setEditing(box)}>
                <Tile emoji={box.emoji} size={52} />
                <span className="row-main"><strong>{box.name}</strong><span className="meta"><small>Congelado {age(box.date)}</small><KindTag kind={box.kind} /></span></span>
              </button>
              <Stepper label={`raciones de ${box.name}`} value={box.portions} onChange={(portions) =>
                void commit([{ kind: 'frozen', id, data: { ...data, portions } }], portions ? undefined : `${box.name}, terminado`)} />
            </div>
          );
        })}
      </div>
      <button className="btn wide" onClick={() => setEditing('nuevo')}><Icon name="mas" size={18} />Apuntar algo congelado</button>
      {editing && <FrozenSheet box={editing === 'nuevo' ? undefined : editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}

function FrozenSheet({ box, onClose }: { box?: With<Frozen>; onClose: () => void }) {
  const { state, commit } = useApp();
  const [draft, setDraft] = useState<Frozen>(box ?? { name: '', emoji: '🍲', portions: 2, date: today(), kind: 'carne' });
  const set = (patch: Partial<Frozen>) => setDraft((d) => ({ ...d, ...patch }));
  const suggestions = !box && draft.name.length > 1 && !draft.recipeId ? state.recipes.filter((r) => matches(r.name, draft.name)).slice(0, 4) : [];
  const { id: _, ...data } = draft as With<Frozen>;
  return (
    <Sheet title={box ? box.name : 'Apuntar algo congelado'} onClose={onClose}
      footer={<button className="btn primary wide" disabled={!draft.name.trim()} onClick={() => {
        void commit([{ kind: 'frozen', id: box?.id ?? newId(), data: { ...data, name: draft.name.trim() } }], 'Guardado'); onClose();
      }}>Guardar</button>}>
      <div className="form">
        <label className="field"><span>¿Qué es?</span><input value={draft.name} placeholder="Lentejas, croquetas…" autoFocus={!box}
          onChange={(e) => set({ name: e.target.value, recipeId: undefined })} /></label>
        {suggestions.length > 0 && <div className="chips wrap">{suggestions.map((r) => <Chip key={r.id} on={false}
          onClick={() => set({ name: r.name, emoji: r.emoji, recipeId: r.id, kind: kindOf(state, r.items) })}>{r.emoji} {r.name}</Chip>)}</div>}
        <div className="split"><strong>Raciones</strong><Stepper label="raciones" value={draft.portions} min={1} onChange={(portions) => set({ portions })} /></div>
        <label className="field"><span>Lleva</span>
          <select value={draft.kind} onChange={(e) => set({ kind: e.target.value as DishKind })}>
            <option value="carne">Carne</option><option value="pescado">Pescado, sin carne</option>
            <option value="vegetariano">Ni carne ni pescado</option><option value="vegano">Nada de origen animal</option>
          </select></label>
        <label className="field"><span>Congelado el</span><input type="date" value={draft.date} max={today()} onChange={(e) => e.target.value && set({ date: e.target.value })} /></label>
      </div>
      {box && <button className="btn ghost danger" onClick={() => { void commit([{ kind: 'frozen', id: box.id, data: null }], `${box.name}, quitado`); onClose(); }}><Icon name="papelera" size={18} />Quitar</button>}
    </Sheet>
  );
}

function Ingredients() {
  const { state, catalog, commit } = useApp();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    for (const s of state.stock) {
      const ing = s.ing ? state.ingredients.get(s.ing) : undefined;
      if (ing?.staple) continue;
      const key = s.ing ?? `x-${s.product ?? s.id}`;
      const g = map.get(key) ?? { key, name: ing?.name ?? s.name, ing, entries: [], total: 0 };
      g.entries.push(s);
      g.total += s.qty;
      if (s.expires && (!g.expires || s.expires < g.expires)) g.expires = s.expires;
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => (a.expires ?? '9').localeCompare(b.expires ?? '9') || a.name.localeCompare(b.name, 'es'));
  }, [state]);
  const shown = groups.filter((g) => !query || matches(g.name, query));
  const current = open ? groups.find((g) => g.key === open) : undefined;

  const add = (i: Ingredient) => {
    const product = catalog.forIngredient(i, state.prefs.get(i.id));
    const id = newId();
    void commit([{ kind: 'stock', id, data: {
      ing: i.id, ...(product && { product: product.id }), name: i.name, unit: i.unit, place: i.place, added: today(),
      qty: product ? packSize(product, i.unit, i.piece) : i.piece ?? 500,
    } }], `${i.name}, apuntado`);
    setAdding(false);
    if (!i.staple) setOpen(i.id);
  };

  return (
    <>
      {groups.length > 6 && <SearchBox value={query} onChange={setQuery} placeholder="Buscar en casa" />}
      {!groups.length && <Empty icon="despensa" title="Aún no hay ingredientes"><p>Lo que marques como comprado aparecerá aquí. Apunta también lo que ya tengas.</p></Empty>}
      <button className="btn wide" onClick={() => setAdding(true)}><Icon name="mas" size={18} />Apuntar un ingrediente</button>
      {PLACES.map(({ id, name }) => {
        const list = shown.filter((g) => g.entries[0].place === id);
        return list.length > 0 && (
          <section key={id}>
            <h2 className="group-title">{name} ({list.length})</h2>
            <div className="rows">{list.map((g) => {
              const left = g.expires ? daysBetween(today(), g.expires) : undefined;
              return (
                <button key={g.key} className="row" onClick={() => setOpen(g.key)}>
                  <Thumb product={catalog.byId.get(g.entries[0].product ?? g.ing?.product ?? '')} catalog={catalog} size={46} />
                  <span className="row-main"><strong>{g.name}</strong>
                    <small className={left !== undefined && left <= 2 ? 'bad' : ''}>{left === undefined ? `Desde ${shortDate(g.entries[0].added)}`
                      : left < 0 ? `Caducó el ${shortDate(g.expires!)}` : left === 0 ? 'Caduca hoy' : `Caduca en ${count(left, 'día')}`}</small></span>
                  <span className="qty">{formatQty(g.total, g.ing ?? g.entries[0])}</span>
                </button>
              );
            })}</div>
          </section>
        );
      })}
      {!query && <Staples />}
      {adding && <IngredientPicker title="¿Qué tienes en casa?" onClose={() => setAdding(false)} onPick={add} />}
      {current && <StockSheet group={current} onClose={() => setOpen(undefined)} />}
    </>
  );
}

export function Staples() {
  const { state, commit } = useApp();
  const list = [...state.ingredients.values()].filter((i) => i.staple).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return (
    <section>
      <h2 className="group-title">Básicos</h2>
      <p className="note">Marca los que tengas. Los que falten se añadirán a la compra cuando una receta los pida.</p>
      <div className="chips wrap">{list.map((i) => {
        const entries = state.stock.filter((s) => s.ing === i.id);
        return <Chip key={i.id} on={entries.length > 0} onClick={() => void commit(toggleStaple(i, entries))}>{i.name}</Chip>;
      })}</div>
    </section>
  );
}

export const toggleStaple = (i: Ingredient, entries: With<Stock>[]): Change[] => (entries.length
  ? entries.map(({ id, ...s }) => ({ kind: 'stock', id, data: { ...s, qty: 0 } }))
  : [{ kind: 'stock', id: `basico-${i.id}`, data: { ing: i.id, name: i.name, qty: 1, unit: i.unit, place: i.place, added: today() } }]);

function StockSheet({ group, onClose }: { group: Group; onClose: () => void }) {
  const { commit } = useApp();
  const unit = group.entries[0].unit;
  const [qty, setQty] = useState(String(Math.round(group.total * 10) / 10));
  const piece = group.ing?.piece;
  const step = unit === 'ud' ? 1 : piece ?? (group.total >= 500 ? 100 : 50);
  const first = group.entries[0];
  const all = (patch: Partial<Stock>) => group.entries.map(({ id, ...s }): Change => ({ kind: 'stock', id, data: { ...s, ...patch } }));
  const value = Number(qty.replace(',', '.'));
  const valid = qty !== '' && Number.isFinite(value) && value >= 0;
  const bump = (n: number) => setQty(String(Math.max(0, Math.round((valid ? value : group.total) + n))));
  return (
    <Sheet title={group.name} onClose={onClose}
      footer={<button className="btn primary wide" disabled={!valid} onClick={() => {
        void commit(setStockTotal(group.entries, value), value === group.total ? undefined : `${group.name}: ${value ? formatQty(value, group.ing ?? { unit }) : 'se ha acabado'}`);
        onClose();
      }}>Guardar</button>}>
      <div className="big-qty">
        <button className="icon-btn" onClick={() => bump(-step)} aria-label="Quitar"><Icon name="menos" /></button>
        <label><input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Cantidad que queda" /><span>{unit === 'ud' ? 'unidades' : unit}</span></label>
        <button className="icon-btn" onClick={() => bump(step)} aria-label="Añadir"><Icon name="mas" /></button>
      </div>
      {piece && valid && <p className="note center">{formatQty(value, group.ing!)}</p>}
      <div className="field"><span>¿Dónde está?</span>
        <Segments label="Lugar" value={first.place} onChange={(place) => void commit(all({ place }))} options={PLACES} /></div>
      <label className="field"><span>Caduca (opcional)</span><input type="date" value={group.expires ?? ''} onChange={(e) => void commit(all({ expires: e.target.value || undefined }))} /></label>
      <button className="btn ghost danger" onClick={() => { void commit(setStockTotal(group.entries, 0), `${group.name}, se ha acabado`); onClose(); }}>Se ha acabado</button>
    </Sheet>
  );
}

function CanCook() {
  const { state } = useApp();
  const [open, setOpen] = useState<Recipe>();
  const [noMeat, setNoMeat] = useState(false);
  const people = Math.max(1, state.members.length);
  const list = useMemo(() => {
    const pool = pantry(state);
    return state.recipes.map((recipe) => ({ recipe, kind: kindOf(state, recipe.items), cover: coverage(state, recipe, people, false, pool) }))
      .filter((x) => x.cover.have > 0 && x.cover.ratio >= 0.3)
      .sort((a, b) => a.cover.missing.length - b.cover.missing.length || b.cover.ratio - a.cover.ratio || a.recipe.minutes - b.recipe.minutes);
  }, [state, people]);
  const shown = list.filter((x) => !noMeat || x.kind !== 'carne').slice(0, 30);
  return (
    <>
      <div className="chips"><Chip on={noMeat} onClick={() => setNoMeat(!noMeat)}>Sin carne</Chip></div>
      {!shown.length && <Empty icon="recetas" title="Falta despensa para sugerir"><p>Apunta lo que tienes en Ingredientes y te diré qué puedes hacer con ello.</p></Empty>}
      <div className="rows">
        {shown.map(({ recipe, kind, cover }) => (
          <button key={recipe.id} className="row" onClick={() => setOpen(recipe)}>
            <Tile emoji={recipe.emoji} size={52} />
            <span className="row-main"><strong>{recipe.name}</strong>
              <span className="meta"><span className="time"><Icon name="reloj" size={15} />{recipe.minutes} min</span><KindTag kind={kind} /></span>
              <small className={cover.missing.length ? '' : 'good'}>{cover.missing.length
                ? `Falta: ${cover.missing.slice(0, 4).map((m) => state.ingredients.get(m.ing)?.name.toLowerCase()).join(', ')}${cover.missing.length > 4 ? '…' : ''}`
                : 'Lo tienes todo'}</small></span>
          </button>
        ))}
      </div>
      {open && <RecipeSheet recipe={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}
