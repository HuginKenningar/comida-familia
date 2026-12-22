import { addDays, weekday } from './dates';
import { accepts, kindOf } from './diet';
import { coverage, pantry } from './needs';
import { dishesOn, eaters, recipeItems, type Change, type State } from './state';
import type { Dish, Recipe } from './types';

export const dishName = (recipe: Recipe, variant?: boolean) => (variant && recipe.variant?.name) || recipe.name;

export const newDish = (date: string, recipe: Recipe, more: Partial<Dish> = {}): Dish => ({
  date, recipeId: recipe.id, name: dishName(recipe, more.variant), emoji: recipe.emoji, order: Date.now(), ...more,
});

/** Rellena los días vacíos: rápido entre semana, variado, aprovechando lo que hay y apto para todos. */
export function suggestWeek(state: State, dates: string[], newId: () => string, random = Math.random): Change[] {
  const recent = new Set(state.dishes
    .filter((d) => d.date >= addDays(dates[0], -14) && d.date <= addDays(dates[dates.length - 1], 7))
    .map((d) => d.recipeId));
  const pool = pantry(state);
  const changes: Change[] = [];
  let previous: string | undefined;

  for (const date of dates) {
    const existing = dishesOn(state, date)[0];
    if (existing) {
      previous = existing.recipeId ? state.recipeById.get(existing.recipeId)?.categories[0] : undefined;
      continue;
    }
    const people = eaters(state, date);
    if (!people.length) continue;
    const weekend = weekday(date) >= 5;
    let best: { recipe: Recipe; score: number; own: string[] } | undefined;

    for (const recipe of state.recipes) {
      if (recent.has(recipe.id)) continue;
      const kind = kindOf(state, recipe.items);
      const own = people.filter((m) => !accepts(m.diet, kind));
      if (own.length) {
        const variant = recipe.variant && kindOf(state, recipeItems(recipe, true));
        if (!variant || !own.every((m) => accepts(m.diet, variant))) continue;
      }
      const score = coverage(state, recipe, people.length, false, pool).ratio * 3
        + (weekend ? (recipe.minutes > 25 ? 2 : 0) : (recipe.minutes <= 25 ? 2 : recipe.minutes <= 45 ? 0 : -4))
        - (recipe.categories[0] === previous ? 3 : 0)
        - (own.length ? 1 : 0)
        + random() * 2;
      if (!best || score > best.score) best = { recipe, score, own: own.map((m) => m.id) };
    }
    if (!best) continue;
    recent.add(best.recipe.id);
    previous = best.recipe.categories[0];
    changes.push({ kind: 'dish', id: newId(), data: newDish(date, best.recipe) });
    if (best.own.length) {
      changes.push({ kind: 'dish', id: newId(), data: newDish(date, best.recipe, { variant: true, forMembers: best.own }) });
    }
  }
  return changes;
}
