import { readFileSync } from 'node:fs';
import { CatalogIndex } from '../src/lib/mercadona';
import { buildState, type Change, type Row } from '../src/lib/state';
import type { Member } from '../src/lib/types';

export const catalog = new CatalogIndex(JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8')));

const all = [true, true, true, true, true, true, true];
const member = (name: string, order: number, more: Partial<Member> = {}): Row => ({
  kind: 'member', id: name.toLowerCase(), data: { name, color: '#000', diet: 'todo', days: all, order, ...more } satisfies Member,
});

/** Familia de prueba: Ana no come carne; Leo no come en casa los lunes. */
export class Family {
  rows = new Map<string, Row>();
  constructor() {
    this.put([
      member('Eva', 0), member('Pau', 1), member('Ana', 2, { diet: 'sin-carne' }),
      member('Leo', 3, { days: [false, true, true, true, true, true, true] }),
    ]);
  }
  put(rows: (Row | Change)[]) {
    for (const r of rows) {
      const key = `${r.kind}/${r.id}`;
      if (r.data === null) this.rows.delete(key);
      else this.rows.set(key, r as Row);
    }
    return this;
  }
  get state() { return buildState([...this.rows.values()]); }
  dish(id: string, date: string, recipeId: string, more = {}) {
    return this.put([{ kind: 'dish', id, data: { date, recipeId, name: recipeId, emoji: '🍽️', order: 0, ...more } }]);
  }
  stock(id: string, ing: string, qty: number, more = {}) {
    return this.put([{ kind: 'stock', id, data: { ing, name: ing, qty, unit: 'g', place: 'nevera', added: '2026-12-01', ...more } }]);
  }
}

export const MON = '2026-12-21';
export const TUE = '2026-12-22';
export const WED = '2026-12-23';
