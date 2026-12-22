import { useMemo, useState } from 'react';
import { useApp } from '../components/app';
import { SearchBox, Sheet, Thumb, Tile } from '../components/ui';
import { packLabel, productUnit, type CatalogIndex } from '../lib/mercadona';
import { ingredientFor, ingredientNamed } from '../lib/purchase';
import type { Change, State } from '../lib/state';
import { euros, matches, norm } from '../lib/text';
import type { Ingredient, Product } from '../lib/types';

export function ProductRow({ product, onClick, selected }: { product: Product; onClick: () => void; selected?: boolean }) {
  const { catalog } = useApp();
  return (
    <button className={`row${selected ? ' selected' : ''}`} onClick={onClick} aria-pressed={selected}>
      <Thumb product={product} catalog={catalog} />
      <span className="row-main"><strong>{product.n}</strong><small>{packLabel(product)}</small></span>
      <span className="price">{euros(product.e)}</span>
    </button>
  );
}

const MEAT = new Set([46, 38, 47, 37, 42, 43, 44, 40, 45, 48, 52, 49, 51, 50, 58, 148]);
const FISH = new Set([31, 32, 34, 36, 149, 150, 122, 123]);
const ANIMAL_SECTIONS = new Set([6, 11]);

/** Ingrediente de cocina para un producto cualquiera del catálogo; lo crea si no existe. */
export function ingredientFromProduct(state: State, catalog: CatalogIndex, p: Product): { ingredient: Ingredient; create?: Change } {
  const known = ingredientFor(state, p) ?? state.ingredients.get(`p-${p.id}`);
  if (known) return { ingredient: known };
  const name = norm(p.n);
  const meat = MEAT.has(p.c) || /\b(pollo|pavo|cerdo|ternera|vacuno|cordero|conejo|jamon|bacon|chorizo|morcilla|carne|salchicha|carrillera)/.test(name);
  const fish = !meat && (FISH.has(p.c) || /\b(atun|merluza|salmon|bacalao|gamba|langostino|pescado|marisco|anchoa|surimi)/.test(name));
  const ingredient: Ingredient = {
    id: `p-${p.id}`, name: p.n.replace(/ Hacendado/g, ''), unit: productUnit(p), place: catalog.placeOf(p), product: p.id, category: p.c, terms: '',
    ...(meat && { meat }), ...(fish && { fish }),
    ...(!meat && !fish && (ANIMAL_SECTIONS.has(catalog.sectionOf(p)?.section ?? 0) || [53, 54, 56].includes(p.c)) && { animal: true }),
  };
  return { ingredient, create: { kind: 'ingredient', id: ingredient.id, data: ingredient } };
}

/** Busca entre los ingredientes de casa y todo el catálogo de Mercadona. */
export function IngredientPicker({ title, onPick, onClose, exclude }: {
  title: string; onPick: (i: Ingredient) => void; onClose: () => void; exclude?: (i: Ingredient) => boolean;
}) {
  const { state, catalog, commit } = useApp();
  const [query, setQuery] = useState('');
  const own = useMemo(() => [...state.ingredients.values()]
    .filter((i) => !exclude?.(i) && (!query || matches(i.name, query)))
    .sort((a, b) => a.name.localeCompare(b.name, 'es')).slice(0, query ? 12 : 200), [state.ingredients, query, exclude]);
  const products = useMemo(() => catalog.search(query, 40), [catalog, query]);

  const pickProduct = (p: Product) => {
    const { ingredient, create } = ingredientFromProduct(state, catalog, p);
    if (create) void commit([create]);
    onPick(ingredient);
  };
  return (
    <Sheet title={title} onClose={onClose} tall>
      <SearchBox value={query} onChange={setQuery} placeholder="Buscar ingrediente o producto" autoFocus />
      {own.length > 0 && <h3 className="group-title">Ingredientes</h3>}
      <div className="rows">
        {own.map((i) => (
          <button key={i.id} className="row" onClick={() => onPick(i)}>
            <Thumb product={catalog.forIngredient(i, state.prefs.get(i.id))} catalog={catalog} size={44} />
            <span className="row-main"><strong>{i.name}</strong></span>
          </button>
        ))}
      </div>
      {products.length > 0 && <h3 className="group-title">Productos de Mercadona</h3>}
      <div className="rows">{products.map((p) => <ProductRow key={p.id} product={p} onClick={() => pickProduct(p)} />)}</div>
      {query.length > 1 && !own.length && !products.length && <p className="note">No hay nada con «{query}». Prueba con otra palabra.</p>}
    </Sheet>
  );
}

/** Elige qué producto de Mercadona se compra para un ingrediente. */
export function ProductPicker({ title, ingredient, current, onPick, onClose }: {
  title: string; ingredient?: Ingredient; current?: string; onPick: (p: Product) => void; onClose: () => void;
}) {
  const { catalog } = useApp();
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    if (query.trim().length > 1) return catalog.search(query, 60);
    if (!ingredient) return [];
    const now = current ? catalog.byId.get(current) : undefined;
    const alternatives = catalog.alternatives(ingredient).filter((p) => p.id !== current);
    return now ? [now, ...alternatives] : alternatives;
  }, [catalog, query, ingredient, current]);
  return (
    <Sheet title={title} onClose={onClose} tall>
      <SearchBox value={query} onChange={setQuery} placeholder="Buscar en Mercadona" autoFocus={!ingredient} />
      <div className="rows">{list.map((p) => <ProductRow key={p.id} product={p} selected={p.id === current} onClick={() => onPick(p)} />)}</div>
      {!list.length && <p className="note">{query.length > 1 ? `No hay productos con «${query}».` : 'Escribe qué buscas: tomate, yogur, galletas…'}</p>}
    </Sheet>
  );
}

/** Añadir a la lista: catálogo o texto libre. */
export function AddToList({ onProduct, onText, onClose }: { onProduct: (p: Product) => void; onText: (t: string) => void; onClose: () => void }) {
  const { state, catalog } = useApp();
  const [query, setQuery] = useState('');
  const list = useMemo(() => catalog.search(query, 60), [catalog, query]);
  const text = query.trim();
  const known = ingredientNamed(state, text);
  return (
    <Sheet title="Añadir a la compra" onClose={onClose} tall>
      <SearchBox value={query} onChange={setQuery} placeholder="Buscar en Mercadona" autoFocus />
      {!text && <p className="note">Busca cualquier producto de alimentación. Para lo demás (servilletas, pilas…), escríbelo y añádelo tal cual.</p>}
      <div className="rows">
        {list.map((p) => <ProductRow key={p.id} product={p} onClick={() => onProduct(p)} />)}
        {text && (
          <button className="row" onClick={() => { onText(text); setQuery(''); }}>
            <Tile emoji="✏️" size={52} /><span className="row-main"><strong>Añadir «{text}»</strong>
              <small>{known ? 'Al comprarlo, irá a la despensa' : 'Solo como nota: no irá a la despensa'}</small></span>
          </button>
        )}
      </div>
    </Sheet>
  );
}
