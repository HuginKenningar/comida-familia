export type Unit = 'g' | 'ml' | 'ud';
export type Place = 'nevera' | 'congelador' | 'despensa';
/** Lo que una persona come: cada nivel excluye más que el anterior. */
export type Diet = 'todo' | 'sin-carne' | 'vegetariana' | 'vegana';
/** Lo que un plato contiene. */
export type DishKind = 'carne' | 'pescado' | 'vegetariano' | 'vegano';

export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  place: Place;
  /** Producto de Mercadona por defecto. */
  product: string;
  /** Subcategoría de Mercadona donde buscar un sustituto. */
  category: number;
  /** Palabras que debe contener el nombre del producto. */
  terms: string;
  meat?: boolean;
  fish?: boolean;
  /** Huevo, lácteo o miel. */
  animal?: boolean;
  /** Básico (aceite, sal, especias): solo se controla si hay o no hay. */
  staple?: boolean;
  /** Peso de una pieza, para mostrar "2 cebollas" en vez de "300 g". */
  piece?: number;
  pieceName?: string;
}

export interface RecipeItem {
  ing: string;
  /** Cantidad por persona; 0 en los básicos. */
  qty: number;
}

export interface Variant {
  name: string;
  /** Ingrediente original → sustituto (o null para quitarlo). */
  swap: Record<string, RecipeItem | null>;
  note: string;
}

export interface Recipe {
  id: string;
  name: string;
  emoji: string;
  minutes: number;
  categories: string[];
  items: RecipeItem[];
  steps: string[];
  variant?: Variant;
  /** Aguanta bien en el congelador. */
  freezes?: boolean;
  custom?: boolean;
}

export interface Member {
  name: string;
  color: string;
  diet: Diet;
  /** Come en casa de lunes (0) a domingo (6) salvo que se cambie ese día. */
  days: boolean[];
  order: number;
}

export interface Settings {
  postalCode?: string;
  warehouse?: string;
}

export interface Attendance { home: boolean }
export interface DayInfo { guests: number }

export interface Dish {
  date: string;
  recipeId?: string;
  frozenId?: string;
  /** Nombre guardado por si la receta o la ración desaparecen. */
  name: string;
  emoji: string;
  /** Usa la variante sin carne de la receta. */
  variant?: boolean;
  /** Si está, este plato sustituye al principal para esas personas. */
  forMembers?: string[];
  /** Raciones de más para congelar. */
  extra?: number;
  cooked?: boolean;
  /** Lo que se descontó al cocinar, para poder deshacerlo. */
  used?: { stockId: string; qty: number }[];
  usedPortions?: number;
  leftoverId?: string;
  order: number;
}

export interface Stock {
  ing?: string;
  product?: string;
  name: string;
  qty: number;
  unit: Unit;
  place: Place;
  added: string;
  expires?: string;
}

export interface Frozen {
  name: string;
  emoji: string;
  recipeId?: string;
  portions: number;
  date: string;
  kind: DishKind;
}

export interface ShopItem {
  ing?: string;
  product?: string;
  name: string;
  unit?: Unit;
  packs: number;
  /** Lo puso el planning: se ajusta y se quita solo. */
  auto?: boolean;
  /** Cuánto pide cada receta que se añadió con «Comprar lo que falta». */
  recipes?: Record<string, number>;
  bought?: boolean;
  boughtAt?: string;
  cleared?: boolean;
}

/** Producto que el usuario prefiere para un ingrediente. */
export interface Preference { product: string }

export interface Kinds {
  member: Member;
  settings: Settings;
  att: Attendance;
  day: DayInfo;
  dish: Dish;
  recipe: Recipe & { hidden?: boolean };
  ingredient: Ingredient;
  pref: Preference;
  stock: Stock;
  frozen: Frozen;
  shop: ShopItem;
}
export type Kind = keyof Kinds;
export const KINDS: Kind[] = ['member', 'settings', 'att', 'day', 'dish', 'recipe', 'ingredient', 'pref', 'stock', 'frozen', 'shop'];
/** Tamaño máximo de un registro; el servidor rechaza lo que lo supere. */
export const MAX_RECORD = 50_000;
export type With<T> = T & { id: string };

/** Producto del catálogo en formato compacto. */
export interface Product {
  id: string;
  /** nombre */ n: string;
  /** envase */ p: string;
  /** miniatura */ t: string;
  /** precio en € */ e: number;
  /** contenido */ s: number | null;
  /** formato: kg, l, ud */ f: string;
  /** peso aproximado */ a?: 1;
  /** peso escurrido */ d?: number;
  /** piezas */ u?: number;
  /** subcategoría */ c: number;
  /** grupo */ g: string;
}
export interface CatalogCategory { id: number; name: string; section: number; sectionName: string }
export interface Catalog { date: string; wh: string; categories: CatalogCategory[]; products: Product[] }
