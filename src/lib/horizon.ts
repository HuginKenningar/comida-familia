import { useSyncExternalStore } from 'react';
import { addDays, monday, today, weekday } from './dates';

// Hasta qué domingo se compra: este o el siguiente. Es una preferencia de cada móvil.
const KEY = 'semanas-compra';
const listeners = new Set<() => void>();
const read = () => {
  const saved = localStorage.getItem(KEY);
  // De jueves en adelante lo normal es comprar ya para la semana que viene.
  return saved ? Number(saved) : weekday(today()) >= 3 ? 2 : 1;
};
export const setWeeks = (n: number) => { localStorage.setItem(KEY, String(n)); listeners.forEach((f) => f()); };
export const useWeeks = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, read);
export const horizonEnd = (weeks: number) => addDays(monday(today()), weeks * 7 - 1);
