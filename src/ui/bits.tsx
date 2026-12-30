import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { RESOURCES, resourceName } from '@engine';
import type { Hand, Resource } from '@engine';
import { COLOURS, EMBLEMS } from '../art/glyphs.ts';
import type { Glyph } from '../art/glyphs.ts';
import { RESOURCE_ART } from '../art/resources.ts';
import { sound } from '../audio/audio.ts';

export function GlyphIcon({ g, cut = 'var(--under, #10262c)', className }: { g: Glyph; cut?: string; className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={`glyph ${className ?? ''}`}><path d={g.d} fill="currentColor" />{g.cut && <path d={g.cut} fill={cut} fillRule="evenodd" />}</svg>;
}
export const ResourcePic = ({ r }: { r: Resource }) => <svg viewBox="0 0 48 48" aria-hidden="true" className="pic" strokeLinejoin="round" strokeLinecap="round">{RESOURCE_ART[r].map((l, i) => <path key={i} d={l.d} fill={l.f ?? 'none'} stroke={l.s} strokeWidth={l.w} />)}</svg>;
export const ResIcon = ({ r }: { r: Resource }) => <span className="res" title={resourceName(r)}><ResourcePic r={r} /></span>;
export const Emblem = ({ colour, size = 30 }: { colour: number; size?: number }) => {
  const c = COLOURS[colour] ?? COLOURS[0];
  return <span className="emblem" style={{ width: size, height: size, background: `radial-gradient(circle at 32% 28%, ${c.light}, ${c.hex} 45%, ${c.dark})`, ['--under' as string]: c.dark }} title={`${c.name} ${EMBLEMS[colour]!.name}`}><GlyphIcon g={EMBLEMS[colour]!} /></span>;
};
export const CardList = ({ h }: { h: Hand }) => <span className="cardlist">{RESOURCES.filter((r) => h[r] > 0).map((r) => <span key={r}><b>{h[r]}</b><ResIcon r={r} /></span>)}</span>;

const P: Record<string, string> = {
  menu: 'M3 5.5h18v2H3zM3 11h18v2H3zM3 16.5h18v2H3z', close: 'M5.6 4.2L12 10.6l6.4-6.4 1.4 1.4L13.4 12l6.4 6.4-1.4 1.4L12 13.4l-6.4 6.4-1.4-1.4L10.6 12 4.2 5.6z',
  sound: 'M3 9v6h4l5 4.5v-15L7 9zM15 8.2q3 3.8 0 7.6l1.3 1q4-4.8 0-9.6zM18 5.6q5 6.4 0 12.8l1.3 1q6-7.4 0-14.8z', mute: 'M3 9v6h4l5 4.5v-15L7 9zM15 9.4l1.2-1.2 2.3 2.3 2.3-2.3L22 9.4 19.7 11.7 22 14l-1.2 1.2-2.3-2.3-2.3 2.3L15 14l2.3-2.3z',
  book: 'M3 4.5q5-1.5 8.3.800V20q-3.3-2-8.3-.800zM21 4.5q-5-1.5-8.3.800V20q3.3-2 8.3-.800z', log: 'M5 3h14v18H5zM8 7v1.6h8V7zM8 11v1.6h8V11zM8 15v1.6h5V15z',
  face: 'M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19zM8.5 8a1.4 1.6 0 1 1 0 3.2a1.4 1.6 0 1 1 0-3.2zM15.5 8a1.4 1.6 0 1 1 0 3.2a1.4 1.6 0 1 1 0-3.2zM7 14h10q-1.5 4-5 4t-5-4z',
  cards: 'M4 6.5l9-2.5 3.5 12.5-9 2.5zM15 5h5v13h-2.5z', tide: 'M5 2h14q1.500 0 1.500 1.500v17q0 1.500-1.500 1.500H5q-1.500 0-1.500-1.500v-17Q3.500 2 5 2zM8 9.200q0-4 4-4t4 3.700q0 2.100-1.900 3.300-.900.600-.900 1.600v.500h-2.500v-.700q0-2 1.600-3.100 1.200-.800 1.200-1.700 0-1.300-1.500-1.300t-1.500 1.700zM10.500 16h2.700v2.700h-2.700z', stats: 'M3 20h18v2H3zM4.500 12h3.500v7H4.500zM10.300 4h3.500v15h-3.500zM16 8.500h3.500V19H16z',
  watch: 'M12 1.500q7.500 0 7.500 8.500v6L14 22h-4l-5.500-6v-6q0-8.500 7.500-8.500zM6.800 9.500v2.800h4V20h2.400v-7.700h4V9.500z', span: 'M2 15L10 7l2.5 2.5-8 8zM12 17l7.5-7.5L22 12l-7.5 7.5z', check: 'M4 12.5l2-2 4 4 8.5-9 2 2L10 18.5z', copy: 'M4 4h11v3H7v9H4zM9 9h11v12H9z', share: 'M17 2.5a3.3 3.3 0 1 1-2.9 4.9L9.6 9.9a3.3 3.3 0 0 1 0 4.2l4.5 2.5a3.3 3.3 0 1 1-1 1.9L8.4 15.8a3.3 3.3 0 1 1 0-7.6l4.7-2.7A3.3 3.3 0 0 1 17 2.5z',
  undo: 'M9 4L3 9.5 9 15v-3.5h5q4 0 4 4t-4 4H8V22h6.5q6.5 0 6.5-6.5T14.5 8.5H9z', bot: 'M11 2h2v3h5v11H6V5h5zM9 9v3h2V9zM13 9v3h2V9zM3 8h2v5H3zM19 8h2v5h-2zM8 17h8v4H8z', crown: 'M3 7l5 4 4-7 4 7 5-4-2 12H5z', home: 'M12 3l10 9h-3v9h-5v-6h-4v6H5v-9H2z', plus: 'M10.5 4h3v6.5H20v3h-6.5V20h-3v-6.5H4v-3h6.5z', minus: 'M4 10.5h16v3H4z', trade: 'M7 4l-5 5 5 5v-3.5h8v-3H7zM17 10l5 5-5 5v-3.5H9v-3h8z', target: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 6a6 6 0 1 1 0 12a6 6 0 1 1 0-12zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z',
};
export const Sym = ({ n }: { n: keyof typeof P }) => <svg viewBox="0 0 24 24" aria-hidden="true" className="glyph"><path d={P[n]} fill="currentColor" fillRule="evenodd" /></svg>;

/** A button that stays reachable when it can't be used, and says why. */
export function Act({ why, onClick, children, className = '', label }: { why?: string | null; onClick: () => void; children: ReactNode; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (!why) setOpen(false); }, [why]);
  return (
    <span className="act" onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)} onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}>
      <button type="button" className={className} aria-disabled={!!why} aria-label={label} aria-describedby={why ? id : undefined} onFocus={(e) => e.currentTarget.matches(':focus-visible') && setOpen(true)} onBlur={() => setOpen(false)}
        onClick={() => { if (why) { sound.play('nope'); setOpen(true); clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 2600); } else onClick(); }}>{children}</button>
      {why && <span role="tooltip" id={id} className={`why ${open ? 'open' : ''}`}>{why}</span>}
    </span>
  );
}

/** `foot` stays in view while the rest scrolls. */
export function Dialog({ title, onClose, children, foot, wide, side }: { title: string; onClose?: (() => void) | undefined; children: ReactNode; foot?: ReactNode; wide?: boolean; side?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => back?.focus?.();
  }, []);
  return (
    <div className={`veil ${side ? 'side' : ''}`} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal={!side} aria-labelledby={id} className={`dialog ${wide ? 'wide' : ''} ${foot ? 'footed' : ''}`}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && onClose) { e.stopPropagation(); onClose(); }
          if (e.key === 'Tab' && !side) {
            const f = [...ref.current!.querySelectorAll<HTMLElement>('button, input, a[href], select')].filter((x) => x.offsetParent);
            const first = f[0], last = f.at(-1);
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
          }
        }}>
        <div className="dialog-head"><h2 id={id}>{title}</h2>{onClose && <button type="button" className="icon" aria-label="Close" onClick={onClose}><Sym n="close" /></button>}</div>
        {foot ? <><div className="dialog-body">{children}</div><div className="dialog-foot">{foot}</div></> : children}
      </div>
    </div>
  );
}

/** Plus and minus for each resource. */
export function Picker({ value, max, onChange, total }: { value: Hand; max: Hand; onChange: (h: Hand) => void; total?: number }) {
  const sum = RESOURCES.reduce((n, r) => n + value[r], 0);
  return (
    <div className="picker">
      {RESOURCES.map((r) => {
        const more = value[r] < max[r] && (total === undefined || sum < total);
        return (
          <div key={r} className={`pick ${value[r] ? 'on' : ''}`}>
            <ResIcon r={r} /><span className="pick-name">{resourceName(r)}</span>
            <div className="stepper">
              <button type="button" aria-label={`Less ${resourceName(r)}`} disabled={!value[r]} onClick={() => onChange({ ...value, [r]: value[r] - 1 })}><Sym n="minus" /></button>
              <output aria-label={resourceName(r)}>{value[r]}</output>
              <button type="button" aria-label={`More ${resourceName(r)}`} disabled={!more} onClick={() => onChange({ ...value, [r]: value[r] + 1 })}><Sym n="plus" /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
export function useSound() {
  const [v, setV] = useState(sound.snapshot());
  useEffect(() => sound.subscribe(() => setV(sound.snapshot())), []);
  return v;
}
