import type { CatalogIndex } from './mercadona';
import { packSize } from './mercadona';
import { dishItems, dishPeople, recipeItems, type Change, type State } from './state';
import type { Recipe, ShopItem, With } from './types';

/** Las cantidades de cocina son aproximadas: con el 90 % de lo que pide la receta, basta. */
const ENOUGH = 0.9;
/** Para que los decimales no pidan un envase de más. */
const EPS = 1e-6;

export interface Missing { ing: string; qty: number }

/** Existencias por ingrediente. */
export function pantry(state: State): Map<string, number> {
  const pool = new Map<string, number>();
  for (const s of state.stock) if (s.ing) pool.set(s.ing, (pool.get(s.ing) ?? 0) + s.qty);
  return pool;
}

function take(state: State, pool: Map<string, number>, ing: string, need: number): number {
  const have = pool.get(ing) ?? 0;
  if (state.ingredients.get(ing)?.staple) return have > 0 ? 0 : 1;
  pool.set(ing, Math.max(0, have - need));
  return have >= need * ENOUGH - EPS ? 0 : need - have;
}

/**
 * Reparte las existencias entre los platos sin cocinar, por orden de fecha, y dice qué falta en cada uno.
 * Al final van las recetas que se apuntaron en la lista sin ponerles día.
 * En los básicos la cantidad que falta es siempre 1 (se tiene o no se tiene).
 */
export function planNeeds(state: State, from: string, to: string) {
  const have = pantry(state);
  const pool = new Map(have);
  const byDish = new Map<string, Missing[]>();
  const total = new Map<string, number>();
  const claims = new Map<string, { all: number; last: number }>();
  const planned = new Set<string>();
  const claim = (ing: string, need: number) => {
    const lack = take(state, pool, ing, need);
    claims.set(ing, { all: (claims.get(ing)?.all ?? 0) + need, last: need });
    if (lack > 0) total.set(ing, state.ingredients.get(ing)?.staple ? 1 : (total.get(ing) ?? 0) + lack);
    return lack;
  };
  for (const dish of state.dishes) {
    if (dish.cooked || dish.date < from || dish.date > to || dish.frozenId) continue;
    const portions = dishPeople(state, dish) + (dish.extra ?? 0);
    const missing: Missing[] = [];
    if (portions > 0) {
      if (dish.recipeId) planned.add(dish.recipeId);
      for (const { ing, qty } of dishItems(state, dish)) {
        const lack = claim(ing, qty * portions);
        if (lack > 0) missing.push({ ing, qty: lack });
      }
    }
    byDish.set(dish.id, missing);
  }
  for (const item of state.shop) {
    if (item.bought || !item.ing) continue;
    for (const [recipe, need] of Object.entries(item.recipes ?? {})) if (!planned.has(recipe)) claim(item.ing, need);
  }
  // Lo mínimo que hay que comprar para que no falte en ningún plato: el margen solo vale para el último que lo usa.
  const least = new Map([...total.keys()].map((ing) => {
    const { all, last } = claims.get(ing)!;
    return [ing, state.ingredients.get(ing)?.staple ? 1 : all - last * (1 - ENOUGH) - (have.get(ing) ?? 0)] as const;
  }));
  return { byDish, total, least, planned };
}

/** Qué parte de una receta se puede hacer con lo que hay. */
export function coverage(state: State, recipe: Recipe, people: number, variant = false, pool = pantry(state)) {
  const items = recipeItems(recipe, variant);
  const missing: Missing[] = [];
  for (const { ing, qty } of items) {
    const staple = state.ingredients.get(ing)?.staple;
    const have = pool.get(ing) ?? 0;
    const need = qty * Math.max(1, people);
    if (staple ? have <= 0 : have < need * ENOUGH - EPS) missing.push({ ing, qty: staple ? 1 : need - have });
  }
  const main = items.filter((i) => !state.ingredients.get(i.ing)?.staple);
  const lacking = missing.filter((m) => !state.ingredients.get(m.ing)?.staple).length;
  return { missing, have: main.length - lacking, total: main.length, ratio: main.length ? 1 - lacking / main.length : 0 };
}

const packsFor = (least: number, pack: number) => Math.max(1, Math.ceil(least / pack - EPS));

export function sizeFor(state: State, catalog: CatalogIndex, item: ShopItem): number {
  const ing = item.ing ? state.ingredients.get(item.ing) : undefined;
  const product = item.product ? catalog.byId.get(item.product) : undefined;
  if (!product) return ing?.piece ?? (item.unit === 'ud' ? 1 : 500);
  return packSize(product, item.unit ?? ing?.unit ?? 'g', ing?.piece);
}

/**
 * Pone la lista de la compra al día con lo que falta para el planning.
 * Respeta lo añadido a mano y solo quita lo que añadió ella misma y ya no hace falta.
 */
export function syncShopping(state: State, catalog: CatalogIndex, from: string, to: string): Change[] {
  const { least } = planNeeds(state, from, to);
  const pending = state.shop.filter((s) => !s.bought);
  const changes: Change[] = [];

  for (const item of pending) {
    if (item.auto || !item.ing) continue;
    const need = least.get(item.ing);
    if (need === undefined) continue;
    const left = need - item.packs * sizeFor(state, catalog, item);
    if (state.ingredients.get(item.ing)?.staple || left <= EPS) least.delete(item.ing);
    else least.set(item.ing, left);
  }

  const autos = new Map<string, With<ShopItem>>();
  for (const item of pending) {
    if (!item.auto || !item.ing) continue;
    if (!least.has(item.ing) || autos.has(item.ing)) changes.push({ kind: 'shop', id: item.id, data: null });
    else autos.set(item.ing, item);
  }

  for (const [id, need] of least) {
    const ing = state.ingredients.get(id);
    if (!ing) continue;
    const product = catalog.forIngredient(ing, state.prefs.get(id));
    const current = autos.get(id);
    const base: ShopItem = {
      ing: id, product: product?.id, name: ing.name, unit: ing.unit, packs: 1, auto: true, ...(current?.recipes && { recipes: current.recipes }),
    };
    base.packs = ing.staple ? 1 : packsFor(need, sizeFor(state, catalog, base));
    if (current && current.product === base.product && current.packs === base.packs) continue;
    changes.push({ kind: 'shop', id: current?.id ?? newAutoId(state, id, from), data: base });
  }
  return changes;
}

/**
 * «Comprar lo que falta» de una receta. Si un ingrediente ya está en la lista para otra cosa, le suma lo de esta;
 * pulsarlo dos veces no duplica nada.
 */
export function listMissing(
  state: State, catalog: CatalogIndex, recipe: Recipe, people: number, variant: boolean, from: string, to: string, newId: () => string,
): Change[] {
  const wanted = new Map(recipeItems(recipe, variant).map((i) => [i.ing, i.qty * people]));
  const { planned } = planNeeds(state, from, to);
  return coverage(state, recipe, people, variant).missing.flatMap(({ ing }): Change[] => {
    const def = state.ingredients.get(ing);
    if (!def) return [];
    const pending = state.shop.filter((s) => !s.bought && s.ing === ing);
    const current = pending.find((s) => s.recipes) ?? pending.find((s) => s.auto) ?? pending[0];
    // Si la receta ya tiene día, el planning ya la ha contado.
    if (current && planned.has(recipe.id)) return [];
    const { id, ...data }: With<ShopItem> = current
      ?? { id: newId(), ing, product: catalog.forIngredient(def, state.prefs.get(ing))?.id, name: def.name, unit: def.unit, packs: 1 };
    const next: ShopItem = { ...data, recipes: { ...data.recipes, [recipe.id]: wanted.get(ing)! } };
    const others = state.shop.filter((s) => s.id !== id);
    const { least } = planNeeds({ ...state, shop: [...others, { ...next, id }] }, from, to);
    const listed = pending.filter((s) => s.id !== id).reduce((sum, s) => sum + s.packs * sizeFor(state, catalog, s), 0);
    if (!def.staple) next.packs = Math.max(data.packs, packsFor((least.get(ing) ?? 0) - listed, sizeFor(state, catalog, next)));
    if (current && next.packs === current.packs && current.recipes?.[recipe.id] === wanted.get(ing)) return [];
    return [{ kind: 'shop', id, data: next }];
  });
}

/** El mismo id en todos los móviles, para que dos personas no dupliquen la lista. */
function newAutoId(state: State, ing: string, from: string) {
  for (let n = 0; ; n++) {
    const id = `auto-${from}-${ing}-${n}`;
    if (!state.shopIds.has(id)) return id;
  }
}
