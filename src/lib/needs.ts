import type { CatalogIndex } from './mercadona';
import { packSize } from './mercadona';
import { dishItems, dishPeople, recipeItems, type Change, type State } from './state';
import type { Recipe, ShopItem, With } from './types';

/** Las cantidades de cocina son aproximadas: con el 90 % de lo que pide la receta, basta. */
const ENOUGH = 0.9;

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
  return have >= need * ENOUGH ? 0 : need - have;
}

/**
 * Reparte las existencias entre los platos sin cocinar, por orden de fecha, y dice qué falta en cada uno.
 * En los básicos la cantidad que falta es siempre 1 (se tiene o no se tiene).
 */
export function planNeeds(state: State, from: string, to: string) {
  const pool = pantry(state);
  const byDish = new Map<string, Missing[]>();
  const total = new Map<string, number>();
  for (const dish of state.dishes) {
    if (dish.cooked || dish.date < from || dish.date > to || dish.frozenId) continue;
    const portions = dishPeople(state, dish) + (dish.extra ?? 0);
    const missing: Missing[] = [];
    if (portions > 0) {
      for (const { ing, qty } of dishItems(state, dish)) {
        const lack = take(state, pool, ing, qty * portions);
        if (lack > 0) {
          missing.push({ ing, qty: lack });
          total.set(ing, state.ingredients.get(ing)?.staple ? 1 : (total.get(ing) ?? 0) + lack);
        }
      }
    }
    byDish.set(dish.id, missing);
  }
  return { byDish, total };
}

/** Qué parte de una receta se puede hacer con lo que hay. */
export function coverage(state: State, recipe: Recipe, people: number, variant = false, pool = pantry(state)) {
  const items = recipeItems(recipe, variant);
  const missing: Missing[] = [];
  for (const { ing, qty } of items) {
    const staple = state.ingredients.get(ing)?.staple;
    const have = pool.get(ing) ?? 0;
    const need = qty * Math.max(1, people);
    if (staple ? have <= 0 : have < need * ENOUGH) missing.push({ ing, qty: staple ? 1 : need - have });
  }
  const main = items.filter((i) => !state.ingredients.get(i.ing)?.staple);
  const lacking = missing.filter((m) => !state.ingredients.get(m.ing)?.staple).length;
  return { missing, have: main.length - lacking, total: main.length, ratio: main.length ? 1 - lacking / main.length : 0 };
}

export const packsFor = (need: number, pack: number) => Math.max(1, Math.ceil((need * ENOUGH) / pack));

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
  const { total } = planNeeds(state, from, to);
  const pending = state.shop.filter((s) => !s.bought);
  const changes: Change[] = [];

  for (const item of pending) {
    if (item.auto || !item.ing) continue;
    const need = total.get(item.ing);
    if (need === undefined) continue;
    const left = need - item.packs * sizeFor(state, catalog, item);
    if (state.ingredients.get(item.ing)?.staple || left <= need * (1 - ENOUGH)) total.delete(item.ing);
    else total.set(item.ing, left);
  }

  const autos = new Map<string, With<ShopItem>>();
  for (const item of pending) {
    if (!item.auto || !item.ing) continue;
    if (!total.has(item.ing) || autos.has(item.ing)) changes.push({ kind: 'shop', id: item.id, data: null });
    else autos.set(item.ing, item);
  }

  for (const [id, need] of total) {
    const ing = state.ingredients.get(id);
    if (!ing) continue;
    const product = catalog.forIngredient(ing, state.prefs.get(id));
    const base: ShopItem = {
      ing: id, product: product?.id, name: ing.name, unit: ing.unit, packs: 1, auto: true,
    };
    base.packs = ing.staple ? 1 : packsFor(need, sizeFor(state, catalog, base));
    const current = autos.get(id);
    if (current && current.product === base.product && current.packs === base.packs) continue;
    changes.push({ kind: 'shop', id: current?.id ?? newAutoId(state, id, from), data: base });
  }
  return changes;
}

/** El mismo id en todos los móviles, para que dos personas no dupliquen la lista. */
function newAutoId(state: State, ing: string, from: string) {
  for (let n = 0; ; n++) {
    const id = `auto-${from}-${ing}-${n}`;
    if (!state.shopIds.has(id)) return id;
  }
}
