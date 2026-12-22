import type { Ingredient, Unit } from './types';

/** Minúsculas y sin acentos, para buscar. */
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const matches = (text: string, query: string) => {
  const t = norm(text);
  return norm(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
};

const num = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/** Redondea a medias piezas: 1, 1½, 2… */
function pieces(n: number) {
  const half = Math.max(0.5, Math.round(n * 2) / 2);
  const whole = Math.floor(half);
  if (half === whole) return String(whole);
  return whole ? `${whole}½` : '½';
}

export function formatAmount(qty: number, unit: Unit) {
  if (unit === 'ud') return `${pieces(qty)} ud`;
  if (qty >= 1000) return `${(qty / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} ${unit === 'g' ? 'kg' : 'l'}`;
  return `${num(qty >= 20 ? Math.round(qty / 5) * 5 : Math.round(qty))} ${unit}`;
}

/** "2 (300 g)" para lo que se cuenta por piezas; "300 g" para lo demás. */
export function formatQty(qty: number, ing: Pick<Ingredient, 'unit' | 'piece' | 'pieceName'>) {
  // Más de una docena de piezas se entiende mejor en peso (una malla de ajos no son "50 dientes").
  if (!ing.piece || ing.unit === 'ud' || qty / ing.piece > 12) return formatAmount(qty, ing.unit);
  const count = pieces(qty / ing.piece);
  const plural = count === '1' || count === '½' ? '' : 's';
  return `${count}${ing.pieceName ? ` ${ing.pieceName}${plural}` : ' ud'} (${formatAmount(qty, ing.unit)})`;
}

export const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
