import { describe, expect, it } from 'vitest';
import { cook, uncook } from '../src/lib/cook';
import { week } from '../src/lib/dates';
import { accepts, conflicts, kindOf, proposals } from '../src/lib/diet';
import { packSize } from '../src/lib/mercadona';
import { coverage, listMissing, planNeeds, syncShopping } from '../src/lib/needs';
import { buy, ingredientFor, ingredientNamed, itemFromProduct, setStockTotal, undoBuy } from '../src/lib/purchase';
import { attKey, dishPeople, eaters, recipeItems } from '../src/lib/state';
import { suggestWeek } from '../src/lib/suggest';
import { formatQty } from '../src/lib/text';
import type { ShopItem } from '../src/lib/types';
import { catalog, Family, MON, TUE, WED } from './helpers';

const item = (f: Family, ing: string) => f.state.shop.find((s) => s.ing === ing && !s.bought);

describe('quién come en casa', () => {
  it('usa el patrón habitual y los cambios de un día concreto', () => {
    const f = new Family();
    expect(eaters(f.state, MON).map((m) => m.id)).toEqual(['eva', 'pau', 'ana']);
    f.put([{ kind: 'att', id: attKey(MON, 'leo'), data: { home: true } }, { kind: 'att', id: attKey(MON, 'eva'), data: { home: false } }]);
    expect(eaters(f.state, MON).map((m) => m.id)).toEqual(['pau', 'ana', 'leo']);
  });

  it('el plato propio de alguien le quita del principal; los invitados suman al principal', () => {
    const f = new Family().dish('a', TUE, 'pollo-limon').dish('b', TUE, 'pollo-limon', { variant: true, forMembers: ['ana'] });
    f.put([{ kind: 'day', id: TUE, data: { guests: 2 } }]);
    const [main, own] = f.state.dishes;
    expect(dishPeople(f.state, main)).toBe(5);
    expect(dishPeople(f.state, own)).toBe(1);
  });
});

describe('dieta', () => {
  it('avisa si hay carne y come en casa quien no la come', () => {
    const f = new Family().dish('a', TUE, 'pollo-limon');
    expect(conflicts(f.state, TUE)[0].members.map((m) => m.id)).toEqual(['ana']);
    f.put([{ kind: 'att', id: attKey(TUE, 'ana'), data: { home: false } }]);
    expect(conflicts(f.state, TUE)).toEqual([]);
  });

  it('no avisa con pescado ni cuando ya tiene su plato', () => {
    expect(conflicts(new Family().dish('a', TUE, 'salmon-soja').state, TUE)).toEqual([]);
    const f = new Family().dish('a', TUE, 'pollo-limon').dish('b', TUE, 'pollo-limon', { variant: true, forMembers: ['ana'] });
    expect(conflicts(f.state, TUE)).toEqual([]);
  });

  it('propone variante, después lo congelado apto y después recetas aptas', () => {
    const f = new Family().dish('a', TUE, 'pollo-limon');
    const box = { emoji: '🍲', portions: 2, date: MON };
    f.put([
      { kind: 'frozen', id: 'ok', data: { ...box, name: 'Pisto', kind: 'vegetariano' } },
      { kind: 'frozen', id: 'no', data: { ...box, name: 'Lentejas con chorizo', kind: 'carne' } },
    ]);
    const list = proposals(f.state, conflicts(f.state, TUE)[0]);
    expect(list.slice(0, 2).map((p) => p.type)).toEqual(['variante', 'congelado']);
    expect(list.filter((p) => p.type === 'congelado')).toHaveLength(1);
    for (const p of list) if (p.type === 'receta') expect(accepts('sin-carne', kindOf(f.state, p.recipe.items))).toBe(true);
  });
});

describe('lista de la compra', () => {
  it('calcula envases enteros descontando lo que hay', () => {
    // 4 personas × 90 g = 360 g; hay 100 g → faltan 260 g → un paquete de 500 g
    const f = new Family().dish('a', TUE, 'macarrones-atun').stock('s', 'macarrones', 100);
    expect(planNeeds(f.state, MON, WED).total.get('macarrones')).toBe(260);
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(item(f, 'macarrones')).toMatchObject({ packs: 1, product: '6326' });
    // 4 × 45 g de atún = 180 g escurridos, justo un pack de 3 latas
    expect(item(f, 'atun')!.packs).toBe(1);
    // Los básicos que faltan se piden una vez
    expect(item(f, 'aceite')!.packs).toBe(1);
  });

  it('no reparte dos veces las mismas existencias', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun').dish('b', WED, 'macarrones-brocoli').stock('s', 'macarrones', 360);
    const { byDish } = planNeeds(f.state, MON, WED);
    expect(byDish.get('a')!.some((m) => m.ing === 'macarrones')).toBe(false);
    expect(byDish.get('b')!.find((m) => m.ing === 'macarrones')!.qty).toBe(360);
  });

  it('es repetible, se ajusta al planning y respeta lo añadido a mano', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put([{ kind: 'shop', id: 'm', data: { name: 'Yogures', packs: 2 } }]);
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(syncShopping(f.state, catalog, MON, WED)).toEqual([]);
    f.put([{ kind: 'dish', id: 'a', data: null }]);
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(f.state.shop.map((s) => s.id)).toEqual(['m']);
  });

  it('cuenta lo que ya está en la lista a mano', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put([{ kind: 'shop', id: 'm', data: { ing: 'macarrones', product: '6326', name: 'Macarrones', unit: 'g', packs: 1 } }]);
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(f.state.shop.filter((s) => s.ing === 'macarrones')).toHaveLength(1);
  });

  it('comprado pasa a la despensa una sola vez y se puede deshacer', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put(syncShopping(f.state, catalog, MON, WED));
    const before = item(f, 'macarrones')!;
    f.put(buy(f.state, catalog, before, TUE));
    f.put(buy(f.state, catalog, before, TUE));
    expect(f.state.stock).toHaveLength(1);
    expect(f.state.stock[0]).toMatchObject({ ing: 'macarrones', qty: 500, unit: 'g', place: 'despensa' });
    expect(planNeeds(f.state, MON, WED).total.has('macarrones')).toBe(false);
    f.put(undoBuy(f.state.shop.find((s) => s.bought)!));
    expect(f.state.stock).toEqual([]);
    expect(item(f, 'macarrones')).toBeDefined();
  });

  it('una compra archivada no se pisa al volver a necesitar lo mismo', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put(syncShopping(f.state, catalog, MON, WED));
    const first = item(f, 'macarrones')!;
    f.put(buy(f.state, catalog, first, TUE));
    const { id, ...bought } = f.state.shop.find((s) => s.id === first.id)!;
    f.put([{ kind: 'shop', id, data: { ...bought, cleared: true } }]);
    f.dish('b', WED, 'macarrones-brocoli');
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(item(f, 'macarrones')!.id).not.toBe(first.id);
  });

  it('no molesta si cambia la cantidad pero no los envases', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put(syncShopping(f.state, catalog, MON, WED));
    f.put([{ kind: 'day', id: TUE, data: { guests: 1 } }]);
    expect(syncShopping(f.state, catalog, MON, WED).map((c) => (c.data as ShopItem).ing)).toEqual(['atun']);
  });

  it('usa el producto que prefiere la familia', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun').put([{ kind: 'pref', id: 'macarrones', data: { product: '6250' } }]);
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(item(f, 'macarrones')!.product).toBe('6250');
  });
});

describe('compra entre dispositivos y recetas', () => {
  const buyAll = (f: Family) => { for (const i of f.state.shop.filter((x) => !x.bought)) f.put(buy(f.state, catalog, i, TUE)); };
  const base = new Family().state;
  // Solo se estorban las recetas que comparten algún ingrediente que no sea básico.
  const items = new Map(base.recipes.map((r) => [r.id, new Set(r.items.map((i) => i.ing).filter((i) => !base.ingredients.get(i)!.staple))]));
  const pairs = base.recipes.flatMap((a) => base.recipes.filter((b) => a.id !== b.id && [...items.get(a.id)!].some((i) => items.get(b.id)!.has(i))).map((b) => [a.id, b.id]));

  it('comprar la lista basta para dos recetas cualesquiera, con 1 a 5 personas', () => {
    expect(pairs.length).toBeGreaterThan(1000);
    const again: string[] = [];
    pairs.forEach(([a, b], n) => {
      const f = new Family().dish('a', TUE, a).dish('b', WED, b);
      const people = 1 + (n % 5);
      f.put([...f.state.members.slice(people).map((m) => ({ kind: 'member' as const, id: m.id, data: null })), { kind: 'day', id: TUE, data: { guests: Math.max(0, people - 4) } }]);
      f.put(syncShopping(f.state, catalog, MON, WED));
      buyAll(f);
      if (syncShopping(f.state, catalog, MON, WED).length) again.push(`${a}+${b} (${people})`);
    });
    expect(again).toEqual([]);
  });

  it('un móvil atrasado no deshace lo comprado en otro', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put(syncShopping(f.state, catalog, MON, WED));
    // El otro móvil planifica otra receta sin saber aún de la compra, y reescribe el artículo.
    const late = new Family().put([...f.rows.values()]).dish('b', WED, 'macarrones-brocoli');
    const rewrite = syncShopping(late.state, catalog, MON, WED);
    const id = item(f, 'macarrones')!.id;
    expect(rewrite.some((c) => c.id === id)).toBe(true);
    buyAll(f);
    f.dish('b', WED, 'macarrones-brocoli').put(rewrite);
    expect(f.state.shop.find((s) => s.id === id)).toMatchObject({ bought: true });
    // Lo que aún falte se pide aparte, y al comprarlo se suma.
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(item(f, 'macarrones')!.id).not.toBe(id);
    buyAll(f);
    expect(f.state.stock.filter((s) => s.ing === 'macarrones').reduce((n, s) => n + s.qty, 0)).toBe(1000);
    expect(syncShopping(f.state, catalog, MON, WED)).toEqual([]);
  });

  it('un móvil atrasado que quita el artículo comprado no bloquea la siguiente compra', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put(syncShopping(f.state, catalog, MON, WED));
    const { id } = item(f, 'macarrones')!;
    buyAll(f);
    f.put([{ kind: 'shop', id, data: null }]).dish('b', WED, 'macarrones-brocoli');
    f.put(syncShopping(f.state, catalog, MON, WED));
    expect(item(f, 'macarrones')).toBeDefined();
    expect(item(f, 'macarrones')!.id).not.toBe(id);
  });

  it('deshacer una compra la deja otra vez pendiente', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put(syncShopping(f.state, catalog, MON, WED));
    buyAll(f);
    f.put(undoBuy(f.state.shop.find((s) => s.ing === 'macarrones')!));
    expect(item(f, 'macarrones')).toBeDefined();
  });

  it('«Comprar lo que falta» suma las recetas y no duplica al repetir', () => {
    const f = new Family();
    let n = 0;
    const press = (id: string, people = 4) => listMissing(f.state, catalog, f.state.recipeById.get(id)!, people, false, MON, WED, () => `n${n++}`);
    f.put(press('macarrones-atun'));
    expect(item(f, 'macarrones')!.packs).toBe(1);
    expect(press('macarrones-atun')).toEqual([]);
    f.put(press('macarrones-brocoli'));
    expect(f.state.shop.filter((s) => s.ing === 'macarrones')).toHaveLength(1);
    expect(item(f, 'macarrones')!.packs).toBe(2);
    expect(press('macarrones-brocoli')).toEqual([]);
    // Ponerles día después no pide nada más.
    f.dish('a', TUE, 'macarrones-atun').dish('b', WED, 'macarrones-brocoli');
    expect(syncShopping(f.state, catalog, MON, WED)).toEqual([]);
    buyAll(f);
    expect(syncShopping(f.state, catalog, MON, WED)).toEqual([]);
  });

  it('una receta sin día se suma a lo que ya pide el planning', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun');
    f.put(syncShopping(f.state, catalog, MON, WED));
    f.put(listMissing(f.state, catalog, f.state.recipeById.get('macarrones-brocoli')!, 4, false, MON, WED, () => crypto.randomUUID()));
    expect(f.state.shop.filter((s) => s.ing === 'macarrones').map((s) => s.packs)).toEqual([2]);
    expect(syncShopping(f.state, catalog, MON, WED)).toEqual([]);
    // La que ya está en el planning no se cuenta dos veces.
    expect(listMissing(f.state, catalog, f.state.recipeById.get('macarrones-atun')!, 4, false, MON, WED, () => 'x')).toEqual([]);
  });

  it('reconoce un ingrediente escrito a mano', () => {
    const named = (t: string) => ingredientNamed(base, t)?.id;
    expect(named('Tomates')).toBe(named('tomate'));
    expect(named('limones')).toBe('limon');
    expect(named(' MACARRONES ')).toBe('macarrones');
    expect(named('servilletas')).toBeUndefined();
    expect(named('')).toBeUndefined();
  });
});

describe('productos de Mercadona', () => {
  const size = (id: string, unit: 'g' | 'ml' | 'ud', piece?: number) => packSize(catalog.byId.get(id)!, unit, piece);
  it('convierte los envases', () => {
    expect(size('31505', 'ud')).toBe(12); // docena de huevos
    expect(size('18092', 'g')).toBe(180); // 3 latas de atún, peso escurrido
    expect(size('26761', 'g')).toBe(500); // congelado sin unit_size
    expect(size('4240', 'ml')).toBe(1000); // aceite
    expect(size('22081', 'ml')).toBe(950); // caldo que se vende por kg
    expect(size('69139', 'g', 100)).toBe(100); // manojo por unidad
  });

  it('reconoce el ingrediente de un producto parecido y elige el más concreto', () => {
    const f = new Family().state;
    expect(ingredientFor(f, catalog.byId.get('3682')!)!.id).toBe('pollo-pechuga');
    expect(ingredientFor(f, catalog.byId.get('69162')!)!.id).toBe('cebolla-roja');
    expect(itemFromProduct(f, catalog.byId.get('17132')!).ing).toBe('tomate-frito');
  });

  it('busca un equivalente si el producto de serie desaparece', () => {
    const ing = { ...new Family().state.ingredients.get('pollo-pechuga')!, product: 'no-existe' };
    expect(catalog.forIngredient(ing)!.n).toMatch(/pechuga.*pollo/i);
  });

  it('busca sin acentos', () => {
    expect(catalog.search('limon')[0].n).toMatch(/^Lim[oó]n/);
    expect(catalog.search('calabacin').length).toBeGreaterThan(1);
  });
});

describe('cocinar', () => {
  it('descuenta primero lo más antiguo, guarda sobras y se puede deshacer', () => {
    const f = new Family().dish('a', TUE, 'macarrones-atun', { extra: 2 })
      .stock('nuevo', 'macarrones', 500, { added: '2026-12-20' }).stock('viejo', 'macarrones', 300, { added: '2026-12-01' })
      .stock('aceite', 'aceite', 1000);
    const start = JSON.stringify([...f.rows]);
    f.put(cook(f.state, f.state.dishes[0], 2, TUE));
    // 6 raciones × 90 = 540 g
    expect(f.state.stock.find((s) => s.id === 'nuevo')!.qty).toBe(260);
    expect(f.state.stock.some((s) => s.id === 'viejo')).toBe(false);
    expect(f.state.stock.find((s) => s.id === 'aceite')!.qty).toBe(1000);
    expect(f.state.frozen[0]).toMatchObject({ portions: 2, kind: 'pescado', recipeId: 'macarrones-atun' });
    f.put(uncook(f.state.dishes[0], (kind, id) => f.rows.get(`${kind}/${id}`)?.data as never));
    expect(JSON.parse(JSON.stringify([...f.rows]))).toEqual(JSON.parse(start));
  });

  it('un plato congelado gasta raciones', () => {
    const f = new Family().put([{ kind: 'frozen', id: 'z', data: { name: 'Pisto', emoji: '🍳', portions: 5, date: MON, kind: 'vegetariano' } }]);
    f.put([{ kind: 'dish', id: 'a', data: { date: TUE, frozenId: 'z', name: 'Pisto', emoji: '🍳', order: 0 } }]);
    f.put(cook(f.state, f.state.dishes[0], 0, TUE));
    expect(f.state.frozen[0].portions).toBe(1);
  });

  it('dice qué se puede cocinar con lo que hay', () => {
    const f = new Family().stock('g', 'garbanzos', 400).stock('a', 'atun', 180).stock('t', 'tomate', 500);
    const c = coverage(f.state, f.state.recipeById.get('ensalada-garbanzos')!, 2);
    expect([c.have, c.total]).toEqual([3, 5]);
  });
});

describe('existencias', () => {
  it('cambia el total repartiendo entre entradas', () => {
    const f = new Family().stock('v', 'arroz-redondo', 300, { added: '2026-11-01' }).stock('n', 'arroz-redondo', 1000);
    f.put(setStockTotal(f.state.stock, 900));
    expect(f.state.stock.map((s) => [s.id, s.qty])).toEqual([['n', 900]]);
    f.put(setStockTotal(f.state.stock, 1200));
    expect(f.state.stock[0].qty).toBe(1200);
  });
});

describe('rellenar semana', () => {
  it('llena los días vacíos sin conflictos ni repeticiones, con cualquier azar', () => {
    for (const r of [0, 0.3, 0.7, 0.99]) {
      let n = 0;
      let x = r;
      const f = new Family().dish('fijo', WED, 'paella-marisco');
      f.put(suggestWeek(f.state, week(MON), () => `d${n++}`, () => (x = (x * 7.3 + 0.17) % 1)));
      const main = f.state.dishes.filter((d) => !d.forMembers);
      expect(main).toHaveLength(7);
      expect(new Set(main.map((d) => d.recipeId)).size).toBe(7);
      expect(f.state.dishes.filter((d) => d.date === WED)).toHaveLength(1);
      for (const d of week(MON)) expect(conflicts(f.state, d)).toEqual([]);
    }
  });
});

describe('texto', () => {
  it('muestra piezas y pesos', () => {
    const cebolla = new Family().state.ingredients.get('cebolla')!;
    expect(formatQty(300, cebolla)).toBe('2 ud (300 g)');
    expect(formatQty(10, new Family().state.ingredients.get('ajo')!)).toBe('2 dientes (10 g)');
    expect(formatQty(1500, { unit: 'ml' })).toBe('1,5 l');
  });
  it('la variante cambia solo lo que toca', () => {
    const r = new Family().state.recipeById.get('pollo-curry')!;
    expect(recipeItems(r, true).some((i) => i.ing === 'garbanzos')).toBe(true);
    expect(recipeItems(r, true)).toHaveLength(r.items.length);
  });
});
