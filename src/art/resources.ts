/** Full-colour resource pictures on a 48 x 48 grid: flat layers, painted back to front. */
import type { Resource } from '@engine';

export interface Layer { d: string; f?: string; s?: string; w?: number }
type P = [number, number];
const n1 = (v: number) => Math.round(v * 100) / 100;
const pts = (...p: P[]) => `M${p.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}Z`;
const disc = (x: number, y: number, r: number) => `M${n1(x - r)} ${n1(y)}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

function log(x: number, y: number): Layer[] {
  const r = 7.2, vx = 17, vy = -8.5, len = Math.hypot(vx, vy), nx = (-vy / len) * r, ny = (vx / len) * r;
  const body = `M${n1(x + nx)} ${n1(y + ny)}L${n1(x + vx + nx)} ${n1(y + vy + ny)}A${r} ${r} 0 0 0 ${n1(x + vx - nx)} ${n1(y + vy - ny)}L${n1(x - nx)} ${n1(y - ny)}Z`;
  const along = (k: number) => `M${n1(x + nx * k)} ${n1(y + ny * k)}l${vx} ${vy}`;
  return [
    { d: body, f: '#7a4a26', s: '#2e1a0c', w: 1.6 }, { d: along(-0.55), s: '#a56b3a', w: 2 }, { d: along(0.25) + along(0.68), s: '#55301a', w: 1.2 },
    { d: disc(x, y, r), f: '#e6b877', s: '#2e1a0c', w: 1.6 }, { d: disc(x, y, 4.7) + disc(x, y, 2.2), s: '#b07a3e', w: 1.1 },
  ];
}
function brick(x: number, y: number): Layer[] {
  const w = 19, h = 9, dx = 7, dy = -6;
  return [
    { d: pts([x, y], [x + dx, y + dy], [x + w + dx, y + dy], [x + w + dx, y + dy + h], [x + w, y + h], [x, y + h]), f: '#c4512d', s: '#4d1a0c', w: 1.8 },
    { d: pts([x + 0.8, y - 0.4], [x + dx, y + dy + 0.7], [x + w + dx - 1.2, y + dy + 0.7], [x + w - 0.4, y - 0.4]), f: '#ee9468' },
    { d: pts([x + w + 0.3, y + 0.3], [x + w + dx - 0.8, y + dy + 1.4], [x + w + dx - 0.8, y + dy + h - 0.4], [x + w + 0.3, y + h - 0.9]), f: '#8f3419' },
    { d: `M${x + 3} ${y + 3}h5M${x + 11} ${y + 6}h4.500`, s: '#dd7348', w: 1.3 },
  ];
}
/** A stalk from the tie to (x, y) with an ear of kernels at its head. */
function ear(x: number, y: number, deg: number): Layer[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const at = (u: number, v: number) => `${n1(x + u * c - v * s)} ${n1(y + u * s + v * c)}`;
  const kernel = (u: number, side: number) => `M${at(u, 0)}Q${at(u + 1.4, side * 4)} ${at(u + 5.4, side * 2.7)}Q${at(u + 4.4, side * 0.2)} ${at(u, 0)}Z`;
  const all = [0, 3.4, 6.8].flatMap((u) => [kernel(u, 1), kernel(u, -1)]).join('') + `M${at(9, 0)}Q${at(12, 2.3)} ${at(15.5, 0)}Q${at(12, -2.3)} ${at(9, 0)}Z`;
  return [{ d: `M24 31L${at(0, 0)}`, s: '#7c4e10', w: 2.8 }, { d: `M24 31L${at(0, 0)}`, s: '#e2a834', w: 1.4 }, { d: all, f: '#f6c645', s: '#8a5510', w: 0.9 }];
}
const FLEECE = [[13, 21, 6], [18, 16, 6.4], [25, 14.5, 6.6], [32, 17, 6.2], [35.5, 23, 5.8], [32, 29, 6], [25, 31, 6.2], [17.5, 30, 6], [12.5, 26.5, 5.4]] as const;
const woolD = FLEECE.map(([x, y, r]) => disc(x, y, r)).join('') + disc(24, 23, 9);

export const RESOURCE_ART: Record<Resource, Layer[]> = {
  lumber: [...log(9.5, 36.5), ...log(24, 38), ...log(16, 24.500)],
  brick: [...brick(1.8, 35), ...brick(21.5, 35), ...brick(11.5, 22)],
  wool: [
    { d: 'M15.500 31v10M20.500 32v10.500M28.500 32v10.500M33 31v10', s: '#2c2622', w: 3.4 },
    { d: woolD, s: '#4a4238', w: 2.6 }, { d: woolD, f: '#f6f1e4' },
    { d: 'M14 27.500q3 3.500 6.500 1M22 31.500q4 2.500 7.500-1M17 19.500q3-3 6-.500M27 21q3.500-2.500 6 .500M20 25q3 2.500 6 0', s: '#cfc4ae', w: 1.5 },
    { d: 'M35 15.500q5.500-3.500 9.500.500q3 4.500.300 9q-3 3.500-6.300.500q-4.500-4.500-3.500-10Z', f: '#3a322c', s: '#1f1a16', w: 1.2 },
    { d: 'M36.500 16.500q-4.500-2-5.500 1.500q2 2.500 5.500 1Z', f: '#4c4239', s: '#1f1a16', w: 1 }, { d: disc(41, 19.4, 1.1), f: '#fff' },
  ],
  grain: [
    ...ear(10.5, 19, -118), ...ear(37.5, 19, -62), ...ear(16.5, 16.5, -103), ...ear(31.5, 16.5, -77), ...ear(24, 15.5, -90),
    { d: 'M20 32L13.500 45.500Q24 48.500 34.500 45.500L28 32Z', f: '#dd9f2c', s: '#7c4e10', w: 1.5 }, { d: 'M22 35L18.500 45.500M24 35v11M26 35l3.500 10.500', s: '#a87118', w: 1.2 },
    { d: 'M18.500 29.500h11v5h-11Z', f: '#b4452a', s: '#5a1f10', w: 1.4 },
  ],
  ore: [
    { d: pts([4, 34], [9, 19], [20, 8], [33, 9], [43, 20], [45, 33], [35, 42], [14, 42]), f: '#76828f', s: '#262d35', w: 2 },
    { d: pts([10, 20], [20, 9.3], [24, 21], [16, 28]), f: '#b9c4ce' }, { d: pts([20, 9.3], [32.6, 10], [35, 21], [24, 21]), f: '#d5dde3' },
    { d: pts([5.2, 33.6], [10, 20], [16, 28], [14.500, 41]), f: '#8e9aa6' }, { d: pts([35, 21], [42, 20.6], [43.8, 32.6], [34.6, 40.8], [31, 31]), f: '#4d5864' },
    { d: pts([24, 21], [35, 21], [31, 31], [16, 28]), f: '#9ba7b2' },
    { d: 'M27 24.500l3.500-1.500 1 2.500-3 1.500ZM18 34.500l4-1 1 2.500-4 1.500ZM36.500 29l2.500-2 1.500 3-2.500 1.500Z', f: '#f0b24a' },
  ],
};

type Ctx = CanvasRenderingContext2D;
/** Paints a resource centred on (x, y), `size` wide in the current units. */
export function paintResource(c: Ctx, r: Resource, x: number, y: number, size: number): void {
  c.save();
  c.translate(x - size / 2, y - size / 2); c.scale(size / 48, size / 48);
  c.lineJoin = 'round'; c.lineCap = 'round';
  for (const l of RESOURCE_ART[r]) { const p = new Path2D(l.d); if (l.f) { c.fillStyle = l.f; c.fill(p); } if (l.s) { c.strokeStyle = l.s; c.lineWidth = l.w ?? 1; c.stroke(p); } }
  c.restore();
}
/** The same picture as SVG markup. */
export const resourceSvg = (r: Resource): string =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">${RESOURCE_ART[r].map((l) => `<path d="${l.d}" fill="${l.f ?? 'none'}"${l.s ? ` stroke="${l.s}" stroke-width="${l.w ?? 1}"` : ''}/>`).join('')}</svg>`;
