/** Mystery card pictures: one bold emblem each on a sunburst, in the same flat, outlined style as the pieces. */
import { RESOURCES } from '@engine';
import type { TideKind } from '@engine';
import { paintResource } from './resources.ts';

export const CARD_W = 300, CARD_H = 400;
type Pt = [number, number];
const INK = '#2a1c12';
const SKY: Record<TideKind, [string, string, string]> = {
  watch: ['#f0c9a0', '#c4583c', '#7c2c22'], spring: ['#f6e3a8', '#79b0a4', '#2f6a68'], salvage: ['#fdeeb4', '#dfa23c', '#96591a'],
  toll: ['#ecd0f0', '#8f5aa6', '#4b2a62'], cove: ['#d8f0f4', '#4f93b8', '#1f4c74'],
};

export function tideArt(kind: TideKind): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = CARD_W * 1.5; cv.height = CARD_H * 1.5;
  const c = cv.getContext('2d')!;
  c.scale(1.5, 1.5); c.lineJoin = 'round'; c.lineCap = 'round';
  const W = CARD_W, H = CARD_H, X = W / 2, Y = 178, [light, mid, dark] = SKY[kind];
  const poly = (fill: string, pts: Pt[], w = 6) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fillStyle = fill; c.fill(); if (w) { c.strokeStyle = INK; c.lineWidth = w; c.stroke(); } };
  const path = (d: string, fill: string | null, w = 6, ink = INK) => { const p = new Path2D(d); if (fill) { c.fillStyle = fill; c.fill(p); } if (w) { c.strokeStyle = ink; c.lineWidth = w; c.stroke(p); } };
  const disc = (x: number, y: number, r: number, fill: string, w = 5) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); if (w) { c.strokeStyle = INK; c.lineWidth = w; c.stroke(); } };

  const g = c.createRadialGradient(X, Y, 10, X, Y, 270);
  g.addColorStop(0, light); g.addColorStop(0.55, mid); g.addColorStop(1, dark);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,255,255,.13)';
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, b = a + Math.PI / 14; c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(a) * 420, Y + Math.sin(a) * 420); c.lineTo(X + Math.cos(b) * 420, Y + Math.sin(b) * 420); c.fill(); }

  if (kind === 'watch') {
    // A great helm with a plume, in front of a shield.
    path('M58 150H242V236Q236 306 150 344Q64 306 58 236Z', '#2f6f86'); path('M150 153V338M61 222H239', null, 20, '#e9d9ae');
    path('M146 84Q150 30 214 34Q250 42 238 78Q214 66 196 84Q176 104 160 98Z', '#d8442c');
    path('M92 190Q90 84 150 82Q210 84 208 190V240L176 282H124L92 240Z', '#aeb9c1'); path('M150 84Q206 88 205 190V238L175 279H150Z', '#808d98', 0);
    path('M98 164H202V184H162V270H138V184H98Z', '#1b2128', 5);
    for (const [x, y] of [[112, 214], [112, 234], [188, 214], [188, 234]] as const) disc(x, y, 4, '#1b2128', 0);
  } else if (kind === 'spring') {
    path('M-10 210Q70 150 150 200T310 186V410H-10Z', '#5f9a4a'); path('M-10 262Q90 220 170 256T310 246V410H-10Z', '#82b657');
    path('M150 192Q196 212 146 244Q82 282 158 322Q210 352 176 410H64Q92 356 44 322Q-8 268 92 232Q136 214 132 192Z', '#d9bd8a');
    path('M141 200Q158 214 118 238Q46 278 108 322Q146 352 122 404', null, 5, '#a3824f');
    for (const [x, y, k] of [[214, 236, 1], [240, 306, 1.4], [40, 214, 0.9]] as const) { path(`M${x} ${y - 46 * k}L${x + 20 * k} ${y}H${x - 20 * k}Z`, '#2f6b3b', 5); path(`M${x} ${y}v${10 * k}`, null, 7); }
    poly('#c9ced0', [[196, 372], [196, 336], [212, 322], [228, 336], [228, 372]], 5); path('M204 346h16M204 358h16', null, 4);
  } else if (kind === 'salvage') {
    RESOURCES.forEach((r, i) => paintResource(c, r, [70, 226, 150, 112, 190][i]!, [168, 170, 116, 200, 204][i]!, [96, 96, 112, 100, 96][i]!));
    path('M44 226H256L228 344Q150 366 72 344Z', '#b9773a'); path('M52 262Q150 284 248 262M60 298Q150 320 240 298', null, 7, '#7c4a1e');
    path('M96 238L104 344M150 242V352M204 238L196 344', null, 5, '#7c4a1e'); path('M38 218H262V240H38Z', '#d99750');
  } else if (kind === 'toll') {
    for (const [x, n] of [[74, 3], [150, 5], [226, 4]] as const) for (let i = 0; i < n; i++) { const y = 352 - i * 19; path(`M${x - 40} ${y - 12}v14a40 13 0 0 0 80 0v-14a40 13 0 0 0-80 0Z`, '#d58f1f', 5); path(`M${x - 40} ${y - 12}a40 13 0 0 0 80 0a40 13 0 0 0-80 0Z`, '#ffd865', 5); }
    path('M62 116L108 162L150 78L192 162L238 116L222 226H78Z', '#f6bd35'); path('M78 206H222V238H78Z', '#e29a20');
    for (const [x, y] of [[62, 112], [150, 74], [238, 112]] as const) disc(x, y, 12, '#d8442c');
    for (const x of [106, 150, 194]) disc(x, 222, 8, x === 150 ? '#3f93b8' : '#d8442c', 4);
  } else {
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const a = Math.PI / 2 + s * (0.35 + i * 0.36), x = X + Math.cos(a) * 112, y = Y + 22 + Math.sin(a) * 112; c.save(); c.translate(x, y); c.rotate(a + s * 0.95); path('M-26 0Q0-20 26 0Q0 20-26 0Z', '#5f9a4a', 4.5); c.restore(); }
    const star = (r: number, k: number): Pt[] => Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * k : r; return [X + Math.cos(a) * q, Y + 16 + Math.sin(a) * q]; });
    poly('#ffd34d', star(92, 0.46), 7);
    const p = star(88, 0.46); for (let i = 0; i < 10; i += 2) { c.beginPath(); c.moveTo(X, Y + 16); c.lineTo(...p[i]!); c.lineTo(...p[(i + 1) % 10]!); c.closePath(); c.fillStyle = '#eaa426'; c.fill(); }
    path('M74 322H226L212 340L226 358H74L88 340Z', '#d8442c');
  }
  return cv;
}
