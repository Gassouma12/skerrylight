/** Icon shapes on a 24 x 24 grid. `d` is the silhouette, `cut` is drawn over it in the background colour. */
import type { Resource, TideKind } from '@engine';

export interface Glyph { d: string; cut?: string }
const o = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;

export const TIDE_GLYPH: Record<TideKind, Glyph> = {
  // A great helm, a road to the horizon, a full basket, a crown and a star.
  watch: { d: 'M12 1.6Q19.6 1.6 19.6 10V16L14.2 22.2H9.8L4.4 16V10Q4.4 1.6 12 1.6Z', cut: 'M6.8 9.6H17.2V12.2H13.1V20H10.9V12.2H6.8Z' },
  spring: { d: 'M9.6 2.4H14.4L22 21.6H2Z', cut: box(11.3, 4.4, 1.4, 3) + box(11.1, 9.6, 1.8, 4) + box(10.8, 16, 2.4, 5) },
  salvage: { d: 'M2.4 11.4H21.6L18.8 21.6H5.200Z' + o(7.6, 7.2, 3.4) + o(16.4, 7.2, 3.4) + o(12, 5.200, 3.6), cut: box(5.200, 14, 13.6, 1.4) + box(6, 17.6, 12, 1.4) },
  toll: { d: 'M2.4 6.6L7.8 11.2L12 3.4L16.2 11.2L21.6 6.6L19.4 17H4.6ZM4.600 18.6h14.8v2.800H4.600Z' },
  cove: { d: 'M12 1.8L15 8.700L22.4 9.4L16.8 14.300L18.400 21.600L12 17.800L5.600 21.600L7.200 14.300L1.600 9.4L9 8.700Z' },
};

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
