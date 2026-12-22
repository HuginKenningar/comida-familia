import { coverage } from './needs';
import { dishItems, dishMembers, dishesOn, eaters, recipeItems, type State } from './state';
import type { Diet, Dish, DishKind, Frozen, Member, Recipe, RecipeItem, With } from './types';

export const DIETS: Record<Diet, { name: string; no: string }> = {
  todo: { name: 'Come de todo', no: '' },
  'sin-carne': { name: 'Sin carne (sí pescado)', no: 'no come carne' },
  vegetariana: { name: 'Vegetariana', no: 'no come carne ni pescado' },
  vegana: { name: 'Vegana', no: 'no come nada de origen animal' },
};

export function kindOf(state: Pick<State, 'ingredients'>, items: RecipeItem[]): DishKind {
  let kind: DishKind = 'vegano';
  for (const { ing } of items) {
    const i = state.ingredients.get(ing);
    if (i?.meat) return 'carne';
    if (i?.fish) kind = 'pescado';
    else if (i?.animal && kind === 'vegano') kind = 'vegetariano';
  }
  return kind;
}

const ALLOWED: Record<Diet, DishKind[]> = {
  todo: ['carne', 'pescado', 'vegetariano', 'vegano'],
  'sin-carne': ['pescado', 'vegetariano', 'vegano'],
  vegetariana: ['vegetariano', 'vegano'],
  vegana: ['vegano'],
};
export const accepts = (diet: Diet, kind: DishKind) => ALLOWED[diet].includes(kind);

export function dishKind(state: State, dish: Dish): DishKind {
  if (dish.frozenId) return state.frozen.find((f) => f.id === dish.frozenId)?.kind
    ?? (dish.recipeId ? kindOf(state, dishItems(state, dish)) : 'vegano');
  return kindOf(state, dishItems(state, dish));
}

export interface Conflict { dish: With<Dish>; members: With<Member>[] }

/** Platos de ese día que alguien de los que lo comerían no puede comer. */
export function conflicts(state: State, date: string): Conflict[] {
  return dishesOn(state, date).filter((d) => !d.cooked).flatMap((dish) => {
    const kind = dishKind(state, dish);
    const members = dishMembers(state, dish).filter((m) => !accepts(m.diet, kind));
    return members.length ? [{ dish, members }] : [];
  });
}

export type Proposal =
  | { type: 'variante'; recipe: Recipe }
  | { type: 'congelado'; frozen: With<Frozen> }
  | { type: 'receta'; recipe: Recipe; missing: number };

/** Alternativas para quien no puede comer el plato: su variante, algo congelado o una receta rápida. */
export function proposals(state: State, conflict: Conflict, limit = 5): Proposal[] {
  const ok = (kind: DishKind) => conflict.members.every((m) => accepts(m.diet, kind));
  const out: Proposal[] = [];
  const recipe = conflict.dish.recipeId ? state.recipeById.get(conflict.dish.recipeId) : undefined;
  if (recipe?.variant && !conflict.dish.variant && ok(kindOf(state, recipeItems(recipe, true)))) {
    out.push({ type: 'variante', recipe });
  }
  for (const f of state.frozen) {
    if (f.portions >= conflict.members.length && ok(f.kind)) out.push({ type: 'congelado', frozen: f });
  }
  const quick = state.recipes
    .filter((r) => r.minutes <= 25 && r.id !== recipe?.id && ok(kindOf(state, r.items)))
    .map((r) => ({ type: 'receta' as const, recipe: r, missing: coverage(state, r, conflict.members.length).missing.length }))
    .sort((a, b) => a.missing - b.missing || a.recipe.minutes - b.recipe.minutes);
  return [...out.slice(0, limit - 1), ...quick].slice(0, limit);
}

export const restricted = (state: State, date: string) => eaters(state, date).filter((m) => m.diet !== 'todo');
