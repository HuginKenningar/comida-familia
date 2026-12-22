import { INGREDIENTS } from '../data/ingredients';
import { RECIPES } from '../data/recipes';
import { weekday } from './dates';
import type {
  Dish, Frozen, Ingredient, Kind, Kinds, Member, Recipe, RecipeItem, Settings, ShopItem, Stock, With,
} from './types';

export interface Row { kind: Kind; id: string; data: unknown }
/** Un cambio por guardar; data null borra el registro. */
export type Change = { [K in Kind]: { kind: K; id: string; data: Kinds[K] | null } }[Kind];

export interface State {
  members: With<Member>[];
  settings: Settings;
  attendance: Map<string, boolean>;
  guests: Map<string, number>;
  dishes: With<Dish>[];
  recipes: Recipe[];
  recipeById: Map<string, Recipe>;
  hidden: Set<string>;
  ingredients: Map<string, Ingredient>;
  prefs: Map<string, string>;
  stock: With<Stock>[];
  frozen: With<Frozen>[];
  shop: With<ShopItem>[];
  /** Todos los ids usados en la lista, también los archivados o quitados ya comprados: reutilizar uno pisaría su compra. */
  shopIds: Set<string>;
}

/** Entrada de la despensa que crea la compra de un artículo. */
export const purchaseId = (itemId: string) => `compra-${itemId}`;

export function buildState(rows: Row[]): State {
  const of = <K extends Kind>(kind: K) =>
    rows.filter((r) => r.kind === kind).map((r) => ({ ...(r.data as Kinds[K]), id: r.id }));

  const recipeById = new Map(RECIPES.map((r) => [r.id, r]));
  const hidden = new Set<string>();
  for (const { hidden: isHidden, ...recipe } of of('recipe')) {
    recipeById.set(recipe.id, recipe);
    if (isHidden) hidden.add(recipe.id);
  }
  const stock = of('stock');
  const purchases = new Map(stock.map((s) => [s.id, s]));
  // Un móvil que aún no sabía de la compra puede haber reescrito el artículo. Si está en la despensa, está comprado.
  const shop = of('shop').map((s): With<ShopItem> => {
    const got = purchases.get(purchaseId(s.id));
    return got && !s.bought ? { ...s, bought: true, boughtAt: got.added } : s;
  });
  const ingredients = new Map(INGREDIENTS.map((i) => [i.id, i]));
  for (const i of of('ingredient')) ingredients.set(i.id, i);

  return {
    members: of('member').sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    settings: of('settings')[0] ?? {},
    attendance: new Map(of('att').map((a) => [a.id, a.home])),
    guests: new Map(of('day').map((d) => [d.id, d.guests])),
    dishes: of('dish').sort((a, b) => a.date.localeCompare(b.date) || Number(!!a.forMembers) - Number(!!b.forMembers)
      || a.order - b.order || a.id.localeCompare(b.id)),
    recipes: [...recipeById.values()].filter((r) => !hidden.has(r.id)).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    recipeById,
    hidden,
    ingredients,
    prefs: new Map(of('pref').map((p) => [p.id, p.product])),
    stock: stock.filter((s) => s.qty > 0),
    frozen: of('frozen').filter((f) => f.portions > 0).sort((a, b) => a.date.localeCompare(b.date)),
    shop: shop.filter((s) => !s.cleared),
    shopIds: new Set([...shop.map((s) => s.id), ...stock.filter((s) => s.id.startsWith(purchaseId(''))).map((s) => s.id.slice(purchaseId('').length))]),
  };
}

export const attKey = (date: string, member: string) => `${date}:${member}`;

export const isHome = (state: State, date: string, m: With<Member>) =>
  state.attendance.get(attKey(date, m.id)) ?? m.days[weekday(date)] ?? true;

export const eaters = (state: State, date: string) => state.members.filter((m) => isHome(state, date, m));

export const dishesOn = (state: State, date: string) => state.dishes.filter((d) => d.date === date);

/** Miembros que comen un plato: los asignados o, si es el principal, quienes no tienen plato propio. */
export function dishMembers(state: State, dish: Dish): With<Member>[] {
  const home = eaters(state, dish.date);
  if (dish.forMembers) return home.filter((m) => dish.forMembers!.includes(m.id));
  const own = new Set(dishesOn(state, dish.date).flatMap((d) => d.forMembers ?? []));
  return home.filter((m) => !own.has(m.id));
}

export const dishPeople = (state: State, dish: Dish) =>
  dishMembers(state, dish).length + (dish.forMembers ? 0 : state.guests.get(dish.date) ?? 0);

/** Ingredientes por persona, con los cambios de la variante si toca. */
export function recipeItems(recipe: Recipe, variant = false): RecipeItem[] {
  if (!variant || !recipe.variant) return recipe.items;
  const merged = new Map<string, number>();
  for (const item of recipe.items) {
    const swap = item.ing in recipe.variant.swap ? recipe.variant.swap[item.ing] : item;
    if (swap) merged.set(swap.ing, (merged.get(swap.ing) ?? 0) + swap.qty);
  }
  return [...merged].map(([ing, qty]) => ({ ing, qty }));
}

export function dishItems(state: State, dish: Dish): RecipeItem[] {
  const recipe = dish.recipeId ? state.recipeById.get(dish.recipeId) : undefined;
  return recipe ? recipeItems(recipe, dish.variant) : [];
}
