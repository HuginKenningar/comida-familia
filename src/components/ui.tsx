import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CatalogIndex } from '../lib/mercadona';
import { imageUrl } from '../lib/mercadona';
import type { DishKind, Member, Product } from '../lib/types';
import { Icon, type IconName } from './icons';

/** Panel que sube desde abajo. El botón "atrás" de Android lo cierra. */
export function Sheet({ title, onClose, children, footer, tall }: {
  title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; tall?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} className={`sheet${tall ? ' tall' : ''}`} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-body">
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="cerrar" /></button>
        </header>
        <div className="sheet-scroll">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

export function Avatar({ member, off, size = 34 }: { member: Member; off?: boolean; size?: number }) {
  return <span className={`avatar${off ? ' off' : ''}`} style={{ '--c': member.color, width: size, height: size, fontSize: size * 0.42 } as React.CSSProperties}>
    {[...member.name.trim()][0]?.toUpperCase() ?? '?'}</span>;
}

export function Stepper({ value, onChange, min = 0, max = 99, label, format = String }: {
  value: number; onChange: (n: number) => void; min?: number; max?: number; label: string; format?: (n: number) => string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Menos: ${label}`}><Icon name="menos" size={18} /></button>
      <output>{format(value)}</output>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Más: ${label}`}><Icon name="mas" size={18} /></button>
    </div>
  );
}

const KINDS: Record<DishKind, string> = { carne: 'Con carne', pescado: 'Pescado', vegetariano: 'Vegetariano', vegano: 'Vegano' };
export const KindTag = ({ kind }: { kind: DishKind }) => <span className={`tag ${kind}`}>{KINDS[kind]}</span>;

export const Tile = ({ emoji, size = 48 }: { emoji: string; size?: number }) => (
  <span className="tile" style={{ width: size, height: size, fontSize: size * 0.52 }} aria-hidden="true">{emoji}</span>
);

const SECTION_EMOJI: Record<number, string> = {
  1: '🥬', 2: '🐟', 3: '🥩', 4: '🧀', 5: '🥖', 6: '🥛', 7: '🍪', 8: '☕', 9: '🍫', 10: '🧃', 11: '🍮', 12: '🫒', 13: '🍚', 14: '🥫',
  15: '🥜', 16: '🍕', 17: '❄️', 18: '💧', 19: '🍷',
};
export function Thumb({ product, catalog, size = 52 }: { product?: Product; catalog: CatalogIndex; size?: number }) {
  const [broken, setBroken] = useState(false);
  const url = product && imageUrl(product, size * 3);
  if (!url || broken) return <Tile emoji={SECTION_EMOJI[catalog.sectionOf(product)?.section ?? 0] ?? '🛒'} size={size} />;
  return <img className="thumb" src={url} width={size} height={size} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

export const SearchBox = ({ value, onChange, placeholder, autoFocus }: {
  value: string; onChange: (s: string) => void; placeholder: string; autoFocus?: boolean;
}) => (
  <label className="search">
    <Icon name="buscar" size={20} />
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
      autoFocus={autoFocus} enterKeyHint="search" autoComplete="off" />
  </label>
);

export const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>{children}</button>
);

export function Segments<T extends string>({ value, options, onChange, label }: {
  value: T; options: { id: T; name: string }[]; onChange: (id: T) => void; label: string;
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}
    </div>
  );
}

export const Empty = ({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) => (
  <div className="empty"><Icon name={icon} size={34} /><h3>{title}</h3>{children}</div>
);
