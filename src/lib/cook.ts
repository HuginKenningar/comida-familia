import { dishKind } from './diet';
import { oldestFirst } from './purchase';
import { dishItems, dishPeople, type Change, type State } from './state';
import type { Dish, Frozen, Kinds, Stock, With } from './types';

/** Marca un plato como cocinado: descuenta lo usado y guarda las sobras en el congelador. */
export function cook(state: State, dish: With<Dish>, leftovers: number, today: string): Change[] {
  const { id, ...data } = dish;
  const changes: Change[] = [];
  const people = dishPeople(state, dish);
  const done: Dish = { ...data, cooked: true, used: [] };

  if (dish.frozenId) {
    const box = state.frozen.find((f) => f.id === dish.frozenId);
    if (box) {
      const { id: boxId, ...rest } = box;
      done.usedPortions = Math.min(box.portions, people);
      changes.push({ kind: 'frozen', id: boxId, data: { ...rest, portions: box.portions - done.usedPortions } });
    }
  } else {
    const portions = people + (dish.extra ?? 0);
    for (const { ing, qty } of dishItems(state, dish)) {
      if (state.ingredients.get(ing)?.staple) continue;
      let need = qty * portions;
      for (const { id: stockId, ...s } of state.stock.filter((e) => e.ing === ing).sort(oldestFirst)) {
        if (need <= 0) break;
        const used = Math.min(s.qty, need);
        need -= used;
        done.used!.push({ stockId, qty: used });
        changes.push({ kind: 'stock', id: stockId, data: { ...s, qty: Math.round((s.qty - used) * 100) / 100 } });
      }
    }
    if (leftovers > 0) {
      done.leftoverId = `sobras-${id}`;
      const box: Frozen = {
        name: dish.name, emoji: dish.emoji, portions: leftovers, date: today, kind: dishKind(state, dish),
        ...(dish.recipeId && { recipeId: dish.recipeId }),
      };
      changes.push({ kind: 'frozen', id: done.leftoverId, data: box });
    }
  }
  return [...changes, { kind: 'dish', id, data: done }];
}

/** Deshace cook. Necesita los registros tal como están ahora, incluidos los agotados. */
export function uncook(dish: With<Dish>, get: <K extends 'stock' | 'frozen'>(kind: K, id: string) => Kinds[K] | undefined): Change[] {
  const { id, used = [], usedPortions, leftoverId, cooked: _, ...data } = dish;
  const changes: Change[] = [];
  for (const u of used) {
    const s: Stock | undefined = get('stock', u.stockId);
    if (s) changes.push({ kind: 'stock', id: u.stockId, data: { ...s, qty: Math.round((s.qty + u.qty) * 100) / 100 } });
  }
  if (usedPortions && dish.frozenId) {
    const box = get('frozen', dish.frozenId);
    if (box) changes.push({ kind: 'frozen', id: dish.frozenId, data: { ...box, portions: box.portions + usedPortions } });
  }
  if (leftoverId) changes.push({ kind: 'frozen', id: leftoverId, data: null });
  return [...changes, { kind: 'dish', id, data }];
}
