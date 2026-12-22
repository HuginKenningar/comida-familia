import { describe, expect, it } from 'vitest';
import { INGREDIENTS } from '../src/data/ingredients';
import { CATEGORIES, RECIPES } from '../src/data/recipes';
import { kindOf } from '../src/lib/diet';
import { packSize } from '../src/lib/mercadona';
import { recipeItems } from '../src/lib/state';
import { matches } from '../src/lib/text';
import { catalog, Family } from './helpers';

const state = new Family().state;
const isMeat = (id: string) => state.ingredients.get(id)?.meat;

const MEAT_WORDS = /pollo|pavo|jamón|chorizo|bacon|ternera|cerdo|lomo|costilla|carrillada|carne/i;

describe('recetario', () => {
  it('tiene al menos 50 recetas, 40 rápidas, 20 con más tiempo y 35 sin carne', () => {
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
    expect(RECIPES.length).toBeGreaterThanOrEqual(60);
    expect(RECIPES.filter((r) => r.minutes <= 25).length).toBeGreaterThanOrEqual(40);
    expect(RECIPES.filter((r) => r.minutes > 25).length).toBeGreaterThanOrEqual(20);
    expect(RECIPES.filter((r) => kindOf(state, r.items) !== 'carne').length).toBeGreaterThanOrEqual(35);
  });

  it.each(RECIPES)('$name: ingredientes, categorías y pasos correctos', (r) => {
    for (const { ing, qty } of [...r.items, ...recipeItems(r, true)]) {
      const i = state.ingredients.get(ing);
      expect(i, ing).toBeDefined();
      if (i!.staple) expect(qty, ing).toBe(0);
      else expect(qty, ing).toBeGreaterThan(0);
    }
    expect(r.steps.length).toBeGreaterThanOrEqual(3);
    for (const c of r.categories) expect(CATEGORIES.map((x) => x.id)).toContain(c);
  });

  it('solo las recetas con carne están en la categoría Carne o la llevan en el nombre', () => {
    for (const r of RECIPES) {
      const meat = r.items.some((i) => isMeat(i.ing));
      expect(r.categories.includes('carne'), r.name).toBe(meat);
      if (!meat) {
        expect(r.name).not.toMatch(MEAT_WORDS);
        expect(r.steps.join(' '), r.name).not.toMatch(MEAT_WORDS);
      }
    }
  });

  it('todas las recetas con carne tienen una variante realmente sin carne', () => {
    for (const r of RECIPES.filter((x) => x.categories.includes('carne'))) {
      expect(r.variant, r.name).toBeDefined();
      expect(kindOf(state, recipeItems(r, true)), r.name).not.toBe('carne');
      expect(r.variant!.note.length, r.name).toBeGreaterThan(20);
      expect(r.variant!.name, r.name).not.toMatch(MEAT_WORDS);
      expect(r.variant!.name).not.toBe(r.name);
    }
  });
});

describe('ingredientes', () => {
  it.each(INGREDIENTS)('$name apunta a un producto real de Mercadona', (i) => {
    const p = catalog.byId.get(i.product);
    expect(p).toBeDefined();
    expect(p!.c).toBe(i.category);
    expect(matches(p!.n, i.terms)).toBe(true);
    expect(packSize(p!, i.unit, i.piece)).toBeGreaterThanOrEqual(i.unit === 'ud' ? 1 : 10);
  });

  it('marca como carne todo lo que viene de las secciones de carne y charcutería cárnica', () => {
    const meatCategories = new Set([46, 38, 47, 37, 42, 43, 44, 40, 45, 48, 52, 49, 51, 50, 58]);
    const fishCategories = new Set([31, 32, 34, 36, 149, 150, 122, 123]);
    for (const i of INGREDIENTS) {
      expect(!!i.meat, i.name).toBe(meatCategories.has(i.category));
      if (fishCategories.has(i.category)) expect(i.fish, i.name).toBe(true);
    }
  });
});
