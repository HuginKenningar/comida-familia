import { useMemo, useState } from 'react';
import { newId, useApp } from '../components/app';
import { Icon } from '../components/icons';
import { Empty, Segments, Sheet, Stepper, Thumb, Tile } from '../components/ui';
import { today } from '../lib/dates';
import { horizonEnd, setWeeks, useWeeks } from '../lib/horizon';
import { packLabel, SECTION_ORDER } from '../lib/mercadona';
import { planNeeds, syncShopping } from '../lib/needs';
import { buy, ingredientNamed, itemFromProduct, toStock, undoBuy } from '../lib/purchase';
import type { Change } from '../lib/state';
import { count, euros, formatQty } from '../lib/text';
import type { Product, ShopItem, With } from '../lib/types';
import { AddToList, ProductPicker } from './products';

export function ShoppingScreen() {
  const { state, catalog, commit } = useApp();
  const weeks = useWeeks();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string>();
  const pendingChanges = useMemo(() => syncShopping(state, catalog, today(), horizonEnd(weeks)), [state, catalog, weeks]);
  const more = pendingChanges.filter((c) => c.data !== null).length;
  const less = pendingChanges.length - more;

  const productOf = (i: ShopItem) => (i.product ? catalog.byId.get(i.product) : undefined);
  const todo = state.shop.filter((s) => !s.bought);
  const bought = state.shop.filter((s) => s.bought);
  const groups = useMemo(() => {
    const map = new Map<number, { name: string; items: With<ShopItem>[] }>();
    for (const item of todo) {
      const section = catalog.sectionOf(item.product ? catalog.byId.get(item.product) : undefined);
      const key = section?.section ?? 0;
      if (!map.has(key)) map.set(key, { name: section?.sectionName ?? 'Otras cosas', items: [] });
      map.get(key)!.items.push(item);
    }
    const rank = (id: number) => { const i = SECTION_ORDER.indexOf(id); return i < 0 ? 99 : i; };
    for (const g of map.values()) g.items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    return [...map].sort(([a], [b]) => rank(a) - rank(b)).map(([id, g]) => ({ id, ...g }));
  }, [todo, catalog]);
  const total = todo.reduce((sum, i) => sum + (productOf(i)?.e ?? 0) * i.packs, 0);
  const current = open ? state.shop.find((s) => s.id === open) : undefined;

  const addProduct = (p: Product) => {
    const same = todo.find((i) => i.product === p.id);
    const { id, ...data } = same ?? { id: newId(), ...itemFromProduct(state, p) };
    void commit([{ kind: 'shop', id, data: same ? { ...data, packs: data.packs + 1, auto: false } : data }], `${p.n}, a la lista`);
  };
  // «tomates» escrito a mano es el ingrediente Tomate; «servilletas» se queda como nota.
  const addText = (text: string) => {
    const ing = ingredientNamed(state, text);
    const product = ing && catalog.forIngredient(ing, state.prefs.get(ing.id));
    if (product) addProduct(product);
    else void commit([{ kind: 'shop', id: newId(), data: { ...(ing && { ing: ing.id, unit: ing.unit }), name: ing?.name ?? text, packs: 1 } }], `${text}, a la lista`);
  };

  return (
    <main className="screen">
      <header className="top"><h1>Compra</h1>
        <button className="btn" onClick={() => setAdding(true)}><Icon name="mas" size={18} />Añadir</button></header>
      <Segments label="Comprar para" value={String(weeks)} onChange={(v) => setWeeks(Number(v))}
        options={[{ id: '1', name: 'Hasta este domingo' }, { id: '2', name: 'Hasta el domingo que viene' }]} />
      {pendingChanges.length > 0 && (
        <div className="notice">
          <p>{more ? `Según el planning, hay que apuntar o cambiar ${count(more, 'cosa')}${less ? ` y ${less} que ya no ${less === 1 ? 'hace' : 'hacen'} falta` : ''}.` : `Hay ${count(less, 'cosa')} que ya no ${less === 1 ? 'hace' : 'hacen'} falta.`}</p>
          <button className="btn primary small" onClick={() => void commit(pendingChanges, 'Lista al día')}>Poner al día</button>
        </div>
      )}
      {!todo.length && !bought.length && !pendingChanges.length && (
        <Empty icon="compra" title="No hace falta nada"><p>Cuando planifiques comidas, aquí saldrá lo que te falta. También puedes añadir productos sueltos.</p></Empty>
      )}
      {todo.length > 0 && <p className="count">{count(todo.length, 'cosa')} · unos {euros(total)}</p>}
      {groups.map((g) => (
        <section key={g.id}>
          <h2 className="group-title">{g.name}</h2>
          <ul className="shop-list">
            {g.items.map((item) => {
              const p = productOf(item);
              return (
                <li key={item.id}>
                  <button className="check" aria-label={`Comprado: ${item.name}`} onClick={() => void commit(buy(state, catalog, item, today()))}><Icon name="ok" size={20} /></button>
                  <button className="shop-item" onClick={() => setOpen(item.id)}>
                    {p ? <Thumb product={p} catalog={catalog} /> : <Tile emoji="✏️" size={52} />}
                    <span className="row-main"><strong>{item.packs > 1 && <b className="times">{item.packs} ×</b>} {item.name}</strong>
                      {p && <small>{p.n} · {packLabel(p)}</small>}</span>
                    {p && <span className="price">{euros(p.e * item.packs)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {bought.length > 0 && (
        <section className="bought">
          <div className="split"><h2 className="group-title">Comprado y guardado ({bought.length})</h2>
            <button className="btn ghost small" onClick={() => void commit(bought.map(({ id, ...d }): Change => ({ kind: 'shop', id, data: { ...d, cleared: true } })), 'Lista recogida')}>Quitar de la lista</button></div>
          <ul className="shop-list">
            {bought.map((item) => (
              <li key={item.id}>
                <button className="check on" aria-label={`Deshacer compra: ${item.name}`} onClick={() => void commit(undoBuy(item))}><Icon name="ok" size={20} /></button>
                <span className="row-main"><s>{item.packs > 1 && `${item.packs} × `}{item.name}</s></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {adding && <AddToList onClose={() => setAdding(false)} onProduct={addProduct} onText={addText} />}
      {current && !current.bought && <ItemSheet item={current} onClose={() => setOpen(undefined)} />}
    </main>
  );
}

function ItemSheet({ item, onClose }: { item: With<ShopItem>; onClose: () => void }) {
  const { state, catalog, commit } = useApp();
  const [choosing, setChoosing] = useState(false);
  const weeks = useWeeks();
  const need = item.ing ? planNeeds(state, today(), horizonEnd(weeks)).total.get(item.ing) : undefined;
  const { id, ...data } = item;
  const ing = item.ing ? state.ingredients.get(item.ing) : undefined;
  const product = item.product ? catalog.byId.get(item.product) : undefined;
  return (
    <Sheet title={item.name} onClose={onClose}
      footer={<button className="btn primary wide" onClick={() => { void commit(buy(state, catalog, item, today()), `${item.name}, ${ing || product ? 'a la despensa' : 'comprado'}`); onClose(); }}><Icon name="ok" size={20} />Comprado</button>}>
      {product && (
        <div className="product-head"><Thumb product={product} catalog={catalog} size={92} />
          <div><strong>{product.n}</strong><small>{packLabel(product)} · {euros(product.e)}</small>
            {need && ing && !ing.staple && <small>Os faltan {formatQty(need, ing)}</small>}</div></div>
      )}
      <div className="split"><strong>Cantidad</strong>
        <Stepper label="envases" value={item.packs} min={1} onChange={(packs) => void commit([{ kind: 'shop', id, data: { ...data, packs, auto: false } }])} /></div>
      {(ing || product) && <button className="btn wide" onClick={() => setChoosing(true)}>Cambiar por otro producto</button>}
      {(ing || product) && <button className="btn wide" onClick={() => {
        void commit([{ kind: 'shop', id, data: null }, { kind: 'stock', id: newId(), data: toStock(state, catalog, item, today()) }], `${item.name}, apuntado en la despensa`);
        onClose();
      }}>Ya lo tengo en casa</button>}
      <button className="btn ghost danger" onClick={() => { void commit([{ kind: 'shop', id, data: null }], `${item.name}, fuera de la lista`); onClose(); }}><Icon name="papelera" size={18} />Quitar de la lista</button>
      {choosing && <ProductPicker title={`Cambiar ${item.name.toLowerCase()}`} ingredient={ing} current={item.product} onClose={() => setChoosing(false)}
        onPick={(p) => {
          const changes: Change[] = [{ kind: 'shop', id, data: { ...data, product: p.id, ...(!ing && { name: p.n }) } }];
          // Para la próxima vez.
          if (ing) changes.push({ kind: 'pref', id: ing.id, data: { product: p.id } });
          void commit(changes, 'Producto cambiado');
          setChoosing(false);
        }} />}
    </Sheet>
  );
}
