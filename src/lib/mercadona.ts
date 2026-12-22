// Único sitio que conoce el formato de la API (no oficial) de Mercadona.
import { matches, norm } from './text';
import type { Catalog, CatalogCategory, Ingredient, Place, Product, Unit } from './types';

/** Secciones que no son comida ni bebida. */
const SKIP_SECTIONS = new Set([20, 21, 22, 23, 24, 25, 26]);
const IMAGES = 'https://prod-mercadona.imgix.net/images/';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function compactTree(tree: any): CatalogCategory[] {
  return tree.results
    .filter((s: any) => !SKIP_SECTIONS.has(s.id))
    .flatMap((s: any) => s.categories.map((c: any) => ({ id: c.id, name: c.name, section: s.id, sectionName: s.name })));
}

export function compactCategory(detail: any): Product[] {
  return (detail.categories ?? []).flatMap((group: any) => (group.products ?? []).map((p: any): Product => {
    const q = p.price_instructions;
    return {
      id: String(p.id),
      n: p.display_name,
      p: p.packaging ?? '',
      t: (p.thumbnail ?? '').replace(IMAGES, '').split('?')[0],
      e: Number(q.unit_price),
      s: q.unit_size,
      f: q.size_format,
      ...(q.approx_size ? { a: 1 as const } : {}),
      ...(q.drained_weight ? { d: q.drained_weight } : {}),
      ...(q.total_units ? { u: q.total_units } : {}),
      c: detail.id,
      g: group.name,
    };
  }));
}

export const imageUrl = (p: Product, size = 160) => (p.t ? `${IMAGES}${p.t}?fit=crop&h=${size}&w=${size}` : undefined);

/** Unidad en la que se guarda un producto suelto en la despensa. */
export const productUnit = (p: Product): Unit => (p.f === 'ud' ? 'ud' : p.f === 'l' ? 'ml' : 'g');

/** Contenido útil de un envase en g, ml o ud. Kilos y litros se tratan como equivalentes. */
export function packSize(p: Product, unit: Unit, piece?: number): number {
  const base = p.d ?? p.s ?? 0;
  if (p.f === 'ud') return unit === 'ud' ? base || 1 : (base || 1) * (piece ?? 100);
  if (unit === 'ud') return p.u ?? 1;
  return Math.round(base * 1000) || 1;
}

export function packLabel(p: Product) {
  const size = p.d ?? p.s;
  if (!size) return p.p;
  const amount = p.f === 'ud' ? `${size} ud` : size < 1
    ? `${Math.round(size * 1000)} ${p.f === 'l' ? 'ml' : 'g'}`
    : `${size.toLocaleString('es-ES')} ${p.f}`;
  return `${p.p ? `${p.p} ` : ''}${p.a ? '≈ ' : ''}${amount}`;
}

export class CatalogIndex {
  readonly byId: Map<string, Product>;
  readonly categories: Map<number, CatalogCategory>;
  constructor(readonly catalog: Catalog) {
    this.byId = new Map(catalog.products.map((p) => [p.id, p]));
    this.categories = new Map(catalog.categories.map((c) => [c.id, c]));
  }

  search(query: string, limit = 40): Product[] {
    if (norm(query).trim().length < 2) return [];
    const first = norm(query).trim().split(/\s+/)[0];
    return this.catalog.products
      .filter((p) => matches(p.n, query))
      .sort((a, b) => Number(norm(b.n).startsWith(first)) - Number(norm(a.n).startsWith(first)) || a.n.length - b.n.length)
      .slice(0, limit);
  }

  /** Producto para un ingrediente: el elegido por la familia, el de serie o uno equivalente. */
  forIngredient(ing: Ingredient, preferred?: string): Product | undefined {
    return (preferred ? this.byId.get(preferred) : undefined)
      ?? this.byId.get(ing.product)
      ?? this.alternatives(ing)[0];
  }

  alternatives(ing: Ingredient): Product[] {
    if (!ing.terms) return [];
    return this.catalog.products
      .filter((p) => p.c === ing.category && matches(p.n, ing.terms))
      .sort((a, b) => a.n.length - b.n.length || a.e - b.e);
  }

  sectionOf(p?: Product) {
    return p ? this.categories.get(p.c) : undefined;
  }

  placeOf(p: Product): Place {
    const section = this.sectionOf(p)?.section ?? 0;
    if (section === 17 || p.c === 47 || p.c === 34) return 'congelador';
    if ([1, 2, 3, 4, 11, 16].includes(section) || p.c === 77 || p.c === 75) return 'nevera';
    return 'despensa';
  }
}

/** Orden en el que se suele recorrer la tienda; lo frío, al final. */
export const SECTION_ORDER = [1, 5, 13, 12, 14, 15, 9, 7, 8, 18, 10, 19, 3, 2, 4, 6, 11, 16, 17];
