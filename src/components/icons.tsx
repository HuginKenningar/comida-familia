const PATHS = {
  semana: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 13h3M8 16.5h6',
  recetas: 'M12 6.5C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V19.500',
  compra: 'M3 5h2.500l2 10.500h10.500l2-7.500H6.200M9.500 20a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1zM16.500 20a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1z',
  despensa: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM6 10h12M9 6v1.500M9 13v3',
  ajustes: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1.200-1.500-3-2.300.6-1.500-1.200L15.500 5h-3.300l-.7 2.200-1.800.7L7.600 6.800 5.200 9.200l1.200 2-.4 1.800-2 1 1 3.100 2.300-.3 1.400 1.400-.2 2.300 3.100.8 1.200-2h1.800l1.300 1.900 2.900-1.300-.4-2.300 1.300-1.300 2.300.1.8-3.200z',
  mas: 'M12 5v14M5 12h14', menos: 'M5 12h14', ok: 'M5 12.500l4.500 4.500L19 7.500', cerrar: 'M6 6l12 12M18 6L6 18',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.500 4.500',
  izquierda: 'M14.500 5.500L8 12l6.500 6.500', derecha: 'M9.500 5.500L16 12l-6.500 6.500',
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500V12l3 2', aviso: 'M12 4l9 16H3zM12 10v4M12 17v.01',
  copo: 'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M12 6l-2-2M12 6l2-2M12 18l-2 2M12 18l2 2',
  editar: 'M4 20l1-4L16.500 4.500l3 3L8 19zM14.500 6.500l3 3', papelera: 'M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13',
  varita: 'M5 19L15 9M17 3v4M15 5h4M19.500 11v3M18 12.500h3M9 3.500v3M7.500 5h3',
  compartir: 'M12 15V4M8 7.500L12 3.500l4 4M5 12v8h14v-8', deshacer: 'M8 5L4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9',
  sincro: 'M4 12a8 8 0 0 1 14-5.300L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.300L4 15M4 20v-5h5',
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
