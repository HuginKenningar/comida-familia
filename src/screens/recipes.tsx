import { useMemo, useState } from 'react';
import { newId, useApp } from '../components/app';
import { Icon } from '../components/icons';
import { Chip, Empty, KindTag, SearchBox, Sheet, Stepper, Thumb, Tile } from '../components/ui';
import { CATEGORIES, RECIPES } from '../data/recipes';
import { addDays, DAYS, shortDate, today, weekday } from '../lib/dates';
import { kindOf } from '../lib/diet';
import { coverage, packsFor, pantry, sizeFor } from '../lib/needs';
import { dishesOn, eaters, recipeItems, type Change } from '../lib/state';
import { dishName, newDish } from '../lib/suggest';
import { count, formatQty, matches } from '../lib/text';
import type { Ingredient, Recipe, ShopItem } from '../lib/types';
import { IngredientPicker, ProductPicker } from './products';

const FILTERS = [
  { id: 'prisa', name: 'Con prisa' }, { id: 'tiempo', name: 'Con tiempo' }, { id: 'sin-carne', name: 'Sin carne' },
  { id: 'ya', name: 'Tengo casi todo' }, { id: 'congelar', name: 'Para congelar' },
] as const;
type Filter = (typeof FILTERS)[number]['id'];

export function RecipeBrowser({ onPick, people }: { onPick: (r: Recipe) => void; people: number }) {
  const { state } = useApp();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Set<Filter>>(new Set());
  const [category, setCategory] = useState<string>();
  const toggle = (id: Filter) => setFilters((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    // Con prisa y con tiempo se excluyen.
    if (id === 'prisa') next.delete('tiempo');
    if (id === 'tiempo') next.delete('prisa');
    return next;
  });

  const all = useMemo(() => {
    const pool = pantry(state);
    return state.recipes.map((recipe) => ({ recipe, kind: kindOf(state, recipe.items), cover: coverage(state, recipe, people, false, pool) }));
  }, [state, people]);
  const list = all.filter(({ recipe, kind, cover }) =>
    (!category || recipe.categories.includes(category))
    && (!filters.has('prisa') || recipe.minutes <= 25) && (!filters.has('tiempo') || recipe.minutes > 25)
    && (!filters.has('sin-carne') || kind !== 'carne') && (!filters.has('congelar') || recipe.freezes)
    && (!filters.has('ya') || cover.ratio >= 0.6)
    && (!query || matches(`${recipe.name} ${recipe.items.map((i) => state.ingredients.get(i.ing)?.name).join(' ')}`, query)));
  if (filters.has('ya')) list.sort((a, b) => b.cover.ratio - a.cover.ratio);

  return (
    <>
      <SearchBox value={query} onChange={setQuery} placeholder="Buscar receta o ingrediente" />
      <div className="chips">{FILTERS.map((f) => <Chip key={f.id} on={filters.has(f.id)} onClick={() => toggle(f.id)}>{f.name}</Chip>)}</div>
      <div className="chips categories" role="group" aria-label="Categorías">
        <Chip on={!category} onClick={() => setCategory(undefined)}>Todas</Chip>
        {CATEGORIES.map((c) => <Chip key={c.id} on={category === c.id} onClick={() => setCategory(category === c.id ? undefined : c.id)}>{c.emoji} {c.name}</Chip>)}
      </div>
      <p className="count" aria-live="polite">{count(list.length, 'receta')}</p>
      <div className="recipe-grid">
        {list.map(({ recipe, kind, cover }) => (
          <button key={recipe.id} className="recipe-card" onClick={() => onPick(recipe)}>
            <Tile emoji={recipe.emoji} size={56} />
            <span className="row-main">
              <strong>{recipe.name}</strong>
              <span className="meta"><span className="time"><Icon name="reloj" size={15} />{recipe.minutes} min</span><KindTag kind={kind} /></span>
              {cover.have > 0 && <small className={cover.have === cover.total ? 'good' : ''}>
                {cover.have === cover.total ? 'Tienes todos los ingredientes' : `Tienes ${cover.have} de ${cover.total}`}</small>}
            </span>
          </button>
        ))}
      </div>
      {!list.length && <Empty icon="buscar" title="No hay recetas así"><p>Quita algún filtro o crea la tuya.</p></Empty>}
    </>
  );
}

export function RecipesScreen() {
  const { state } = useApp();
  const [open, setOpen] = useState<string>();
  const [creating, setCreating] = useState(false);
  const recipe = open ? state.recipeById.get(open) : undefined;
  return (
    <main className="screen">
      <header className="top"><h1>Recetas</h1>
        <button className="btn" onClick={() => setCreating(true)}><Icon name="mas" size={18} />Nueva</button></header>
      <RecipeBrowser onPick={(r) => setOpen(r.id)} people={Math.max(1, state.members.length)} />
      {recipe && <RecipeSheet recipe={recipe} onClose={() => setOpen(undefined)} onOpen={setOpen} />}
      {creating && <RecipeEditor onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); setOpen(id); }} />}
    </main>
  );
}

export function RecipeSheet({ recipe, onClose, onOpen, people: initial, variant: startVariant = false }: {
  recipe: Recipe; onClose: () => void; onOpen?: (id: string) => void; people?: number; variant?: boolean;
}) {
  const { state, catalog, commit } = useApp();
  const [people, setPeople] = useState(initial || Math.max(1, state.members.length));
  const [variant, setVariant] = useState(startVariant && !!recipe.variant);
  const [mode, setMode] = useState<'planificar' | 'editar'>();
  const [product, setProduct] = useState<Ingredient>();
  const items = recipeItems(recipe, variant);
  const kind = kindOf(state, items);
  const { missing } = coverage(state, recipe, people, variant);
  const lack = new Map(missing.map((m) => [m.ing, m.qty]));
  const builtIn = RECIPES.some((r) => r.id === recipe.id);
  const main = items.filter((i) => !state.ingredients.get(i.ing)?.staple);
  const staples = items.filter((i) => state.ingredients.get(i.ing)?.staple);

  const addMissing = () => {
    const listed = new Set(state.shop.filter((s) => !s.bought).map((s) => s.ing));
    const changes = missing.filter((m) => !listed.has(m.ing)).flatMap(({ ing, qty }): Change[] => {
      const i = state.ingredients.get(ing);
      if (!i) return [];
      const item: ShopItem = { ing, product: catalog.forIngredient(i, state.prefs.get(ing))?.id, name: i.name, unit: i.unit, packs: 1 };
      item.packs = i.staple ? 1 : packsFor(qty, sizeFor(state, catalog, item));
      return [{ kind: 'shop', id: newId(), data: item }];
    });
    void commit(changes, changes.length ? `${count(changes.length, 'ingrediente')} en la lista de la compra` : 'Ya estaba todo en la lista');
  };
  const duplicate = () => {
    const id = newId();
    void commit([{ kind: 'recipe', id, data: { ...recipe, id, name: `${recipe.name} (copia)`, custom: true } }], 'Copia creada');
    onOpen?.(id);
  };
  const remove = () => {
    void commit(builtIn ? [{ kind: 'recipe', id: recipe.id, data: { ...recipe, hidden: true } }] : [{ kind: 'recipe', id: recipe.id, data: null }],
      `«${recipe.name}» quitada`);
    onClose();
  };

  if (mode === 'editar') return <RecipeEditor recipe={recipe} onClose={() => setMode(undefined)} onSaved={() => setMode(undefined)} />;
  return (
    <Sheet title={recipe.name} onClose={onClose} tall
      footer={<>
        <button className="btn" onClick={addMissing} disabled={!missing.length}><Icon name="compra" size={18} />{missing.length ? `Comprar lo que falta (${missing.length})` : 'Lo tienes todo'}</button>
        <button className="btn primary" onClick={() => setMode('planificar')}><Icon name="semana" size={18} />Planificar</button>
      </>}>
      <div className="recipe-head">
        <Tile emoji={recipe.emoji} size={76} />
        <div>
          <span className="meta"><span className="time"><Icon name="reloj" size={16} />{recipe.minutes} min</span><KindTag kind={kind} />
            {recipe.freezes && <span className="tag ice">Se puede congelar</span>}</span>
          <Stepper label="personas" value={people} min={1} max={30} onChange={setPeople} format={(n) => count(n, 'persona')} />
        </div>
      </div>
      {recipe.variant && (
        <label className="switch-row">
          <span><strong>Versión sin carne</strong><small>{variant ? recipe.variant.note : recipe.variant.name}</small></span>
          <input type="checkbox" role="switch" checked={variant} onChange={(e) => setVariant(e.target.checked)} />
        </label>
      )}
      <h3 className="group-title">Ingredientes</h3>
      <ul className="ingredients">
        {main.map(({ ing, qty }) => {
          const i = state.ingredients.get(ing);
          if (!i) return null;
          const p = catalog.forIngredient(i, state.prefs.get(ing));
          return (
            <li key={ing}>
              <button onClick={() => setProduct(i)} aria-label={`${i.name}: cambiar producto`}>
                <Thumb product={p} catalog={catalog} size={44} />
                <span className="row-main"><strong>{i.name}</strong><small>{p?.n ?? 'Sin producto'}</small></span>
                <span className="qty">{formatQty(qty * people, i)}<small className={lack.has(ing) ? 'bad' : 'good'}>{lack.has(ing) ? 'Falta' : 'Lo tienes'}</small></span>
              </button>
            </li>
          );
        })}
      </ul>
      {staples.length > 0 && <p className="note">Además: {staples.map((s) => state.ingredients.get(s.ing)!.name.toLowerCase()).join(', ')}.</p>}
      <h3 className="group-title">Preparación</h3>
      <ol className="steps">{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <div className="actions">
        <button className="btn ghost" onClick={() => setMode('editar')}><Icon name="editar" size={18} />Editar</button>
        <button className="btn ghost" onClick={duplicate}>Duplicar</button>
        {builtIn && recipe.custom && <button className="btn ghost" onClick={() => void commit([{ kind: 'recipe', id: recipe.id, data: null }], 'Receta original recuperada')}><Icon name="deshacer" size={18} />Volver a la original</button>}
        <button className="btn ghost danger" onClick={remove}><Icon name="papelera" size={18} />Quitar</button>
      </div>
      {mode === 'planificar' && <PlanSheet recipe={recipe} variant={variant} onClose={() => setMode(undefined)} onDone={() => { setMode(undefined); onClose(); }} />}
      {product && <ProductPicker title={product.name} ingredient={product} current={catalog.forIngredient(product, state.prefs.get(product.id))?.id}
        onClose={() => setProduct(undefined)}
        onPick={(p) => { void commit([{ kind: 'pref', id: product.id, data: { product: p.id } }], `${product.name}: ${p.n}`); setProduct(undefined); }} />}
    </Sheet>
  );
}

function PlanSheet({ recipe, variant, onClose, onDone }: { recipe: Recipe; variant: boolean; onClose: () => void; onDone: () => void }) {
  const { state, commit } = useApp();
  const dates = Array.from({ length: 14 }, (_, i) => addDays(today(), i));
  return (
    <Sheet title="¿Qué día?" onClose={onClose}>
      <div className="rows">
        {dates.map((d) => {
          const dishes = dishesOn(state, d);
          return (
            <button key={d} className="row" onClick={() => {
              void commit([{ kind: 'dish', id: newId(), data: newDish(d, recipe, variant ? { variant } : {}) }], `${dishName(recipe, variant)}, el ${DAYS[weekday(d)]}`);
              onDone();
            }}>
              <span className="row-main"><strong className="cap">{d === today() ? 'Hoy' : DAYS[weekday(d)]} {shortDate(d)}</strong>
                <small>{dishes.length ? dishes.map((x) => x.name).join(' · ') : 'Libre'}</small></span>
              <span className="note">{count(eaters(state, d).length, 'persona')}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

export function RecipeEditor({ recipe, onClose, onSaved }: { recipe?: Recipe; onClose: () => void; onSaved: (id: string) => void }) {
  const { state, commit } = useApp();
  const [draft, setDraft] = useState<Recipe>(() => recipe ?? { id: newId(), name: '', emoji: '🍽️', minutes: 20, categories: [], items: [], steps: [] });
  const [steps, setSteps] = useState(draft.steps.join('\n'));
  const [servings, setServings] = useState(1);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<Recipe>) => setDraft((d) => ({ ...d, ...patch }));
  const setItem = (ing: string, qty: number) => set({ items: draft.items.map((i) => (i.ing === ing ? { ing, qty } : i)) });
  const flag = (ing: string, value: string) => {
    const { meat: _m, fish: _f, animal: _a, ...rest } = state.ingredients.get(ing)!;
    void commit([{ kind: 'ingredient', id: ing, data: { ...rest, ...(value && { [value]: true }) } }]);
  };

  const submit = () => {
    if (!draft.name.trim()) return setError('Ponle un nombre a la receta.');
    if (!draft.items.length) return setError('Añade al menos un ingrediente.');
    const zero = draft.items.find((i) => !state.ingredients.get(i.ing)?.staple && !(i.qty > 0));
    if (zero) return setError(`Pon la cantidad de ${state.ingredients.get(zero.ing)?.name.toLowerCase()}.`);
    const data: Recipe = { ...draft, name: draft.name.trim(), emoji: draft.emoji.trim() || '🍽️', steps: steps.split('\n').map((s) => s.trim()).filter(Boolean), custom: true };
    void commit([{ kind: 'recipe', id: draft.id, data }], 'Receta guardada');
    onSaved(draft.id);
  };

  return (
    <Sheet title={recipe ? 'Editar receta' : 'Nueva receta'} onClose={onClose} tall
      footer={<>{error && <p className="error" role="alert">{error}</p>}<button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={submit}>Guardar receta</button></>}>
      <div className="form">
        <div className="form-line">
          <label className="field emoji"><span>Icono</span><input value={draft.emoji} onChange={(e) => set({ emoji: e.target.value })} maxLength={8} /></label>
          <label className="field grow"><span>Nombre</span><input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Macarrones de la abuela" maxLength={120} /></label>
        </div>
        <label className="field"><span>Minutos en total</span>
          <input type="number" inputMode="numeric" min={1} max={600} value={draft.minutes || ''} onChange={(e) => set({ minutes: Number(e.target.value) })} /></label>
        <div className="field"><span>Categorías</span>
          <div className="chips wrap">{CATEGORIES.map((c) => <Chip key={c.id} on={draft.categories.includes(c.id)}
            onClick={() => set({ categories: draft.categories.includes(c.id) ? draft.categories.filter((x) => x !== c.id) : [...draft.categories, c.id] })}>{c.emoji} {c.name}</Chip>)}</div></div>
        <label className="switch-row"><span><strong>Se puede congelar</strong></span>
          <input type="checkbox" role="switch" checked={!!draft.freezes} onChange={(e) => set({ freezes: e.target.checked })} /></label>

        <div className="split"><h3 className="group-title">Ingredientes para</h3>
          <Stepper label="personas" value={servings} min={1} max={12} onChange={setServings} format={(n) => count(n, 'persona')} /></div>
        <ul className="edit-items">
          {draft.items.map(({ ing, qty }) => {
            const i = state.ingredients.get(ing);
            if (!i) return null;
            return (
              <li key={ing}>
                <span className="row-main"><strong>{i.name}</strong>
                  {ing.startsWith('p-') && (
                    <select aria-label={`Tipo de ${i.name}`} value={i.meat ? 'meat' : i.fish ? 'fish' : i.animal ? 'animal' : ''} onChange={(e) => flag(ing, e.target.value)}>
                      <option value="">Vegetal</option><option value="meat">Lleva carne</option><option value="fish">Lleva pescado</option><option value="animal">Huevo o lácteo</option>
                    </select>
                  )}</span>
                {i.staple ? <span className="note">al gusto</span> : (
                  <label className="qty-input"><input type="number" inputMode="decimal" min={0} step="any" aria-label={`Cantidad de ${i.name}`}
                    value={qty ? Math.round(qty * servings * 100) / 100 : ''} onChange={(e) => setItem(ing, Number(e.target.value) / servings)} />{i.unit}</label>
                )}
                <button className="icon-btn" aria-label={`Quitar ${i.name}`} onClick={() => set({ items: draft.items.filter((x) => x.ing !== ing) })}><Icon name="cerrar" size={18} /></button>
              </li>
            );
          })}
        </ul>
        <button className="btn wide" onClick={() => setPicking(true)}><Icon name="mas" size={18} />Añadir ingrediente</button>
        {draft.items.length > 0 && <p className="note">Con estos ingredientes es: <KindTag kind={kindOf(state, draft.items)} /></p>}
        <label className="field"><span>Pasos (uno por línea)</span><textarea rows={7} maxLength={10000} value={steps} onChange={(e) => setSteps(e.target.value)} /></label>
      </div>
      {picking && <IngredientPicker title="Añadir ingrediente" onClose={() => setPicking(false)} exclude={(i) => draft.items.some((x) => x.ing === i.id)}
        onPick={(i) => { if (!draft.items.some((x) => x.ing === i.id)) set({ items: [...draft.items, { ing: i.id, qty: 0 }] }); setPicking(false); }} />}
    </Sheet>
  );
}
