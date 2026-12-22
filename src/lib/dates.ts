const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A mediodía, para que los cambios de hora no muevan el día. */
export const parse = (s: string) => new Date(`${s}T12:00:00`);
export const today = () => iso(new Date());
export function addDays(s: string, n: number) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
/** 0 = lunes … 6 = domingo */
export const weekday = (s: string) => (parse(s).getDay() + 6) % 7;
export const monday = (s: string) => addDays(s, -weekday(s));
export const week = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const shortDate = (s: string) => parse(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
export const longDate = (s: string) => parse(s).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
