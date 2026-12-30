/** Icon shapes on a 24 x 24 grid. `d` is the silhouette, `cut` is drawn over it in the background colour. */
import type { Resource, TideKind } from '@engine';

export interface Glyph { d: string; cut?: string }
const o = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;
/** Leaf or kernel shape from (x,y) towards an angle. */
const leaf = (x: number, y: number, len: number, wide: number, deg: number) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const p = (u: number, v: number) => `${(x + u * c - v * s).toFixed(2)} ${(y + u * s + v * c).toFixed(2)}`;
  return `M${p(0, 0)}Q${p(len / 2, wide)} ${p(len, 0)}Q${p(len / 2, -wide)} ${p(0, 0)}Z`;
};

export const RESOURCE_GLYPH: Record<Resource, Glyph> = {
  lumber: { d: o(7, 16.4, 4.6) + o(17, 16.4, 4.6) + o(12, 7.6, 4.6), cut: [[7, 16.4], [17, 16.4], [12, 7.6]].map(([x, y]) => `M${x! - 2.7} ${y}a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0ZM${x! - 1.5} ${y}a1.5 1.5 0 1 1 3 0a1.5 1.5 0 1 1 -3 0Z`).join('') },
  brick: { d: box(3, 5, 8.2, 4.2) + box(12.4, 5, 8.6, 4.2) + box(3, 10.2, 4, 4.2) + box(8.2, 10.2, 8, 4.2) + box(17.4, 10.2, 3.6, 4.2) + box(3, 15.4, 8.2, 4.2) + box(12.4, 15.4, 8.6, 4.2) },
  wool: { d: o(8, 11, 4) + o(12, 8.8, 4) + o(15.4, 11.6, 4) + o(11.6, 13.4, 4) + o(8, 13.6, 3) + box(7.4, 15, 1.9, 5.4) + box(14, 15, 1.9, 5.4) + 'M17 8.4q4.4 -1.4 5 1.6q-.2 3.6 -3.4 3.8Z', cut: o(20, 10.4, 0.75) },
  grain: { d: 'M11.3 22V7h1.4v15Z' + leaf(12, 7.5, 6.4, 2.6, -90) + [9.5, 13, 16.5].map((y) => leaf(12, y + 1.4, 7.6, 2.9, -42) + leaf(12, y + 1.4, 7.6, 2.9, -138)).join('') },
  ore: { d: 'M3.2 16.4L6.4 8.2L12.4 3.6L18.6 7L21 14.6L16.6 20.4H7.4Z', cut: 'M12.4 3.6L11.2 10.4L6.4 8.2L10.6 11.6L7.4 20.4L12.2 12.2L21 14.6L12.8 10.8Z' },
};
export const TIDE_GLYPH: Record<TideKind, Glyph> = {
  watch: { d: 'M8 21L9.4 10.4H14.6L16 21ZM7.6 9.4V6.2H16.4V9.4ZM12 .8q2.6 2.2 1.6 4.4h-3.2q-1 -1.8 1.6 -4.4Z', cut: 'M11 21v-4.4q1 -1.6 2 0V21Z' },
  spring: { d: 'M2 19.6Q4.6 7 13 5.2q7.2 -.6 7.6 5.4q-.4 3.8 -4 3.6q-2.6 -.6 -2 -3q-4.6 2.4 -1.2 6.4q2.8 2.6 8.6 2Z' },
  salvage: { d: 'M3 13.4H21L18.4 20H6.4ZM11 12.4V3.4L18.4 11.4H12.4V12.4ZM9.8 5.6V11.4H5.2Z' },
  toll: { d: o(12, 12, 9), cut: o(12, 12, 6.9).replace('Z', 'Z') },
  cove: { d: 'M2.6 20.6Q2.6 4 12 3.4Q21.4 4 21.4 20.6H16.6Q17 11.4 12 11.2Q7 11.4 7.4 20.6ZM9 17.6h6l-1.2 3h-3.6Z' },
};
// The toll coin: a ring with a chain link in the middle.
TIDE_GLYPH.toll = { d: o(12, 12, 9.4), cut: 'M4.7 12a7.3 7.3 0 1 0 14.6 0a7.3 7.3 0 1 0 -14.6 0ZM5.9 12a6.1 6.1 0 1 1 12.2 0a6.1 6.1 0 1 1 -12.2 0Z' + leaf(7.4, 12, 9.2, 4.4, 0) };

export const COLOURS = [
  { name: 'Ember', hex: '#c4432b', dark: '#6d1f14', light: '#ee8a68' },
  { name: 'Cobalt', hex: '#2c6fb5', dark: '#143a66', light: '#79b3ea' },
  { name: 'Bone', hex: '#e9dfc8', dark: '#85785c', light: '#fffaf0' },
  { name: 'Plum', hex: '#7d459c', dark: '#3f2053', light: '#bd8ad8' },
  { name: 'Marigold', hex: '#ec9a1c', dark: '#81500a', light: '#ffd07a' },
  { name: 'Jade', hex: '#1f9c86', dark: '#0c4f45', light: '#76dcc6' },
] as const;
export const EMBLEMS: readonly (Glyph & { name: string })[] = [
  { name: 'Flame', d: 'M12 2Q19 8.4 18.4 14.4Q17.6 21.4 12 21.8Q6.2 21.4 5.6 15Q5.6 11 8.6 8.6Q9 11.4 10.4 12Q9.4 6.6 12 2Z' },
  { name: 'Fish', d: 'M2.4 12Q8 4.8 15.6 10.6L21.6 6V18L15.6 13.4Q8 19.2 2.4 12Z', cut: o(7, 11.2, 1.2) },
  { name: 'Moon', d: 'M15.6 2.8A9.6 9.6 0 1 0 21 17.4A8 8 0 0 1 15.6 2.8Z' },
  { name: 'Thistle', d: 'M12 1.8L14 6.4L18 4.2L17 9L21.6 10L17.6 13H6.4L2.4 10L7 9L6 4.2L10 6.4ZM8 14h8q-.6 4 -3.2 4.8V22.4H11.2V18.8Q8.6 18 8 14Z' },
  { name: 'Star', d: 'M12 1.6L14.9 9.1L22.4 12L14.9 14.9L12 22.4L9.1 14.9L1.6 12L9.1 9.1Z' },
  { name: 'Leaf', d: 'M4 20.6Q1.8 6.4 20.6 3.2Q21.8 21 7 18.6L4.8 22Z', cut: 'M7 17.4Q10 11 16.6 7.4Q11.4 12 8.2 17.8Z' },
];
export const RESOURCE_TINT: Record<Resource, string> = { lumber: '#4e8a5c', brick: '#c8623a', wool: '#a9bf67', grain: '#e2ae45', ore: '#8593a6' };

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Paints a glyph centred on (x, y), `size` pixels wide. */
export function paintGlyph(c: Ctx, g: Glyph, x: number, y: number, size: number, fg: string, bg: string): void {
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 24, size / 24);
  c.fillStyle = fg; c.fill(new Path2D(g.d));
  if (g.cut) { c.fillStyle = bg; c.fill(new Path2D(g.cut), 'evenodd'); }
  c.restore();
}
