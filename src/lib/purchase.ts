import type { CatalogIndex } from './mercadona';
import { productUnit } from './mercadona';
import { sizeFor } from './needs';
import { purchaseId, type Change, type State } from './state';
import { matches, norm } from './text';
import type { Ingredient, Product, ShopItem, Stock, With } from './types';

/** Convierte un artículo de la lista en existencias. */
export function toStock(state: State, catalog: CatalogIndex, item: ShopItem, today: string): Stock {
  const ing = item.ing ? state.ingredients.get(item.ing) : undefined;
  const product = item.product ? catalog.byId.get(item.product) : undefined;
  return {
    ...(item.ing && { ing: item.ing }),
    ...(item.product && { product: item.product }),
    name: ing?.name ?? item.name,
    qty: item.packs * sizeFor(state, catalog, item),
    unit: ing?.unit ?? item.unit ?? 'ud',
    // Un producto congelado va al congelador aunque el ingrediente sea normalmente fresco.
    place: product && catalog.placeOf(product) === 'congelador' ? 'congelador'
      : ing?.place ?? (product ? catalog.placeOf(product) : 'despensa'),
    added: today,
  };
}

/** Comprado: pasa a la despensa. El id sale del artículo, así que marcarlo en dos móviles no lo duplica. */
export function buy(state: State, catalog: CatalogIndex, item: With<ShopItem>, today: string): Change[] {
  const { id, ...data } = item;
  const bought: Change = { kind: 'shop', id, data: { ...data, bought: true, boughtAt: today } };
  // Lo apuntado a mano sin producto (servilletas, pilas…) no es comida.
  if (!item.ing && !item.product) return [bought];
  return [bought, { kind: 'stock', id: purchaseId(id), data: toStock(state, catalog, item, today) }];
}

export function undoBuy(item: With<ShopItem>): Change[] {
  const { id, boughtAt: _, ...data } = item;
  return [
    { kind: 'shop', id, data: { ...data, bought: false } },
    { kind: 'stock', id: purchaseId(id), data: null },
  ];
}

/** Ingrediente de cocina al que corresponde un producto del catálogo. */
export function ingredientFor(state: State, product: Product): Ingredient | undefined {
  for (const [ing, id] of state.prefs) if (id === product.id) return state.ingredients.get(ing);
  const all = [...state.ingredients.values()];
  return all.find((i) => i.product === product.id)
    ?? all.filter((i) => i.terms && i.category === product.c && matches(product.n, i.terms))
      .sort((a, b) => b.terms.length - a.terms.length)[0];
}

/** Ingrediente que se llama así, en singular o plural: «Tomates» es «Tomate». */
export function ingredientNamed(state: State, text: string): Ingredient | undefined {
  const same = (a: string, b: string) => a === b || `${a}s` === b || `${a}es` === b;
  const name = norm(text).trim();
  return name ? [...state.ingredients.values()].find((i) => same(norm(i.name), name) || same(name, norm(i.name))) : undefined;
}

export function itemFromProduct(state: State, product: Product): ShopItem {
  const ing = ingredientFor(state, product);
  return {
    ...(ing && { ing: ing.id }),
    product: product.id,
    name: ing?.name ?? product.n,
    unit: ing?.unit ?? productUnit(product),
    packs: 1,
  };
}

/** Fija la cantidad total de un ingrediente repartiéndola entre sus entradas, de la más antigua a la más nueva. */
export function setStockTotal(entries: With<Stock>[], total: number): Change[] {
  const sorted = [...entries].sort(oldestFirst);
  let diff = total - sorted.reduce((sum, s) => sum + s.qty, 0);
  if (diff > 0) {
    const { id, ...last } = sorted[sorted.length - 1];
    return [{ kind: 'stock', id, data: { ...last, qty: last.qty + diff } }];
  }
  const changes: Change[] = [];
  for (const { id, ...s } of sorted) {
    if (diff >= 0) break;
    const used = Math.min(s.qty, -diff);
    diff += used;
    changes.push({ kind: 'stock', id, data: { ...s, qty: s.qty - used } });
  }
  return changes;
}

export const oldestFirst = (a: Stock, b: Stock) =>
  (a.expires ?? '9').localeCompare(b.expires ?? '9') || a.added.localeCompare(b.added);
