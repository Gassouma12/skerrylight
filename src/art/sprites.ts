/** Board pieces drawn once at load. Flat shapes with bold outlines, so they read at a glance. */
import { pips } from '@engine';
import type { Trade } from '@engine';
import { COLOURS, EMBLEMS, RESOURCE_TINT, paintGlyph } from './glyphs.ts';
import { paintResource } from './resources.ts';
import { stream } from './noise.ts';

export const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif';
type C2 = CanvasRenderingContext2D;
/** `px` is pixels per board unit; drawing happens in board units with (0,0) in the middle. */
function sheet(w: number, h: number, px: number, draw: (c: C2) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * px); cv.height = Math.ceil(h * px);
  const c = cv.getContext('2d')!;
  c.scale(px, px);
  c.translate(w / 2, h / 2);
  draw(c);
  return cv;
}
function tone(hex: string, k: number): string {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const f = n.map((v) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)));
  return `rgb(${f.join(',')})`;
}
const poly = (c: C2, ...p: [number, number][]) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
function shadow(c: C2, blur: number, dx: number, dy: number, alpha: number, draw: () => void) {
  const m = c.getTransform().a;
  c.save();
  c.shadowColor = `rgba(5,10,16,${alpha})`; c.shadowBlur = blur * m; c.shadowOffsetX = dx * m; c.shadowOffsetY = dy * m;
  draw();
  c.restore();
}

function plaque(c: C2, x: number, y: number, r: number, colour: number) {
  const k = COLOURS[colour]!;
  shadow(c, 0.012, 0.01, 0.014, 0.8, () => { c.fillStyle = k.dark; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); });
  c.strokeStyle = '#f4dfae'; c.lineWidth = r * 0.14; c.beginPath(); c.arc(x, y, r * 0.93, 0, 7); c.stroke();
  paintGlyph(c, EMBLEMS[colour]!, x, y, r * 1.35, '#fff6de', k.dark);
}
const lantern = (c: C2, x: number, y: number, r: number) => {
  const g = c.createRadialGradient(x, y, 0, x, y, r * 4);
  g.addColorStop(0, 'rgba(255,205,120,.85)'); g.addColorStop(1, 'rgba(255,170,70,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 4, 0, 7); c.fill();
  c.fillStyle = '#fff1c4'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
};

export const SIZE = { settlement: 0.66, city: 0.9, road: 1, robber: 0.8, token: 0.6, harbour: 2, glow: 1, ring: 0.6, bar: 1 } as const;

/** Pieces are flat and boldly outlined: a pale halo, a dark line, then the player's colour. They must stand out from any land. */
function piece(c: C2, outline: () => void, k: (typeof COLOURS)[number], fill: () => void): void {
  c.lineJoin = 'round'; c.lineCap = 'round';
  shadow(c, 0.035, 0.015, 0.03, 0.55, () => { c.strokeStyle = '#fff8e6'; c.lineWidth = 0.085; outline(); c.stroke(); });
  c.strokeStyle = tone(k.dark, -0.45); c.lineWidth = 0.048; outline(); c.stroke();
  fill();
}
type Pt = [number, number];
const shape = (c: C2, fill: string, ...p: Pt[]) => { c.fillStyle = fill; poly(c, ...p); c.fill(); };
const line = (c: C2, col: string, w: number, ...p: Pt[]) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };

export function settlementSprite(colour: number, px: number) {
  return sheet(SIZE.settlement, SIZE.settlement, px, (c) => {
    const k = COLOURS[colour]!, ink = tone(k.dark, -0.45);
    const front: Pt[] = [[-0.225, 0.19], [-0.225, -0.03], [-0.095, -0.2], [0.035, -0.03], [0.035, 0.19]];
    piece(c, () => poly(c, [-0.225, 0.19], [-0.225, -0.03], [-0.095, -0.2], [0.125, -0.2], [0.24, -0.03], [0.24, 0.19]), k, () => {
      shape(c, tone(k.hex, -0.28), [0.035, -0.03], [0.24, -0.03], [0.24, 0.19], [0.035, 0.19]);
      shape(c, k.light, [-0.095, -0.2], [0.125, -0.2], [0.24, -0.03], [0.035, -0.03]);
      shape(c, k.hex, ...front);
      line(c, ink, 0.014, [-0.095, -0.2], [0.035, -0.03], [0.24, -0.03]); line(c, ink, 0.014, [0.035, -0.03], [0.035, 0.19]);
      c.fillStyle = '#ffe3a0'; for (const x of [0.075, 0.155]) c.fillRect(x, 0.045, 0.048, 0.065);
    });
    plaque(c, -0.095, 0.055, 0.078, colour);
  });
}

export function citySprite(colour: number, px: number) {
  return sheet(SIZE.city, SIZE.city, px, (c) => {
    const k = COLOURS[colour]!, ink = tone(k.dark, -0.45);
    piece(c, () => poly(c, [-0.33, 0.26], [-0.33, -0.15], [-0.19, -0.35], [-0.05, -0.15], [-0.05, -0.07], [0.06, -0.19], [0.24, -0.19], [0.345, -0.03], [0.345, 0.26]), k, () => {
      shape(c, tone(k.hex, -0.28), [-0.05, -0.03], [0.345, -0.03], [0.345, 0.26], [-0.05, 0.26]);
      shape(c, k.light, [-0.05, -0.07], [0.06, -0.19], [0.24, -0.19], [0.345, -0.03], [-0.05, -0.03]);
      shape(c, k.hex, [-0.33, 0.26], [-0.33, -0.15], [-0.05, -0.15], [-0.05, 0.26]);
      shape(c, k.light, [-0.33, -0.15], [-0.19, -0.35], [-0.05, -0.15]);
      line(c, ink, 0.015, [-0.33, -0.15], [-0.05, -0.15], [-0.05, 0.26]); line(c, ink, 0.015, [-0.05, -0.03], [0.345, -0.03]);
      c.fillStyle = '#ffe3a0'; for (const x of [0.005, 0.105, 0.205]) c.fillRect(x + 0.01, 0.05, 0.055, 0.075);
      c.fillRect(-0.215, -0.115, 0.05, 0.07);
      c.fillStyle = ink; c.beginPath(); c.moveTo(0.1, 0.26); c.lineTo(0.1, 0.19); c.arc(0.147, 0.19, 0.047, Math.PI, 0); c.lineTo(0.194, 0.26); c.fill();
    });
    plaque(c, -0.19, 0.085, 0.092, colour);
  });
}

/** `angle` in radians. Drawn per direction so the emblem stays upright. */
export function roadSprite(colour: number, angle: number, px: number) {
  return sheet(SIZE.road, SIZE.road, px, (c) => {
    const k = COLOURS[colour]!, L = 0.31, ca = Math.cos(angle), sa = Math.sin(angle), nx = -sa, ny = ca;
    const bar = (w: number, col: string, off = 0, cut = 0) => line(c, col, w, [-(L - cut) * ca + nx * off, -(L - cut) * sa + ny * off], [(L - cut) * ca + nx * off, (L - cut) * sa + ny * off]);
    c.lineCap = 'round';
    shadow(c, 0.03, 0.012, 0.024, 0.5, () => bar(0.178, '#fff8e6'));
    bar(0.146, tone(k.dark, -0.45)); bar(0.108, k.hex);
    bar(0.024, k.light, ny > 0 || nx > 0 ? -0.03 : 0.03, 0.02);
    plaque(c, 0, 0, 0.062, colour);
  });
}

export function tokenSprite(n: number, px: number) {
  return sheet(SIZE.token, SIZE.token, px, (c) => {
    const R = 0.225, hot = n === 6 || n === 8, ink = hot ? '#b3200f' : '#2b2118';
    shadow(c, 0.02, 0.008, 0.016, 0.45, () => { c.fillStyle = '#7d6238'; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); });
    c.fillStyle = '#f7ebcf'; c.beginPath(); c.arc(0, 0, R - 0.014, 0, 7); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = ink;
    c.save(); c.scale(0.01, 0.01); c.font = `700 ${n > 9 ? 22 : 24.5}px ${SERIF}`; c.fillText(String(n), 0, 5); c.restore();
    const p = pips(n);
    for (let i = 0; i < p; i++) { c.beginPath(); c.arc((i - (p - 1) / 2) * 0.041, 0.115, 0.0135, 0, 7); c.fill(); }
  });
}

export function robberSprite(px: number) {
  return sheet(SIZE.robber, SIZE.robber, px, (c) => {
    c.save(); c.filter = `blur(${0.012 * px}px)`; c.fillStyle = 'rgba(4,8,14,.62)'; c.beginPath(); c.ellipse(0.13, 0.17, 0.25, 0.1, 0.55, 0, 7); c.fill(); c.restore();
    const cloak = c.createLinearGradient(-0.18, -0.2, 0.2, 0.22);
    cloak.addColorStop(0, '#5a5568'); cloak.addColorStop(0.45, '#2c2937'); cloak.addColorStop(1, '#100e16');
    // Sack over the shoulder.
    const sack = c.createRadialGradient(0.1, -0.06, 0.01, 0.13, -0.02, 0.12);
    sack.addColorStop(0, '#b0905f'); sack.addColorStop(1, '#4c3820');
    c.fillStyle = sack; c.beginPath(); c.ellipse(0.13, -0.01, 0.095, 0.115, 0.35, 0, 7); c.fill();
    c.strokeStyle = '#2d2012'; c.lineWidth = 0.008; c.beginPath(); c.moveTo(0.08, -0.1); c.lineTo(0.12, -0.12); c.stroke();
    c.fillStyle = cloak; c.beginPath(); c.moveTo(0, -0.24);
    c.bezierCurveTo(0.12, -0.22, 0.13, -0.08, 0.16, 0.06); c.bezierCurveTo(0.19, 0.16, 0.2, 0.2, 0.17, 0.23);
    c.quadraticCurveTo(0.11, 0.2, 0.07, 0.24); c.quadraticCurveTo(0.01, 0.2, -0.05, 0.245); c.quadraticCurveTo(-0.11, 0.2, -0.17, 0.225);
    c.bezierCurveTo(-0.2, 0.16, -0.17, 0.02, -0.14, -0.08); c.bezierCurveTo(-0.12, -0.2, -0.08, -0.24, 0, -0.24); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 0.009;
    for (const [a, b] of [[-0.07, -0.11], [0, -0.01], [0.07, 0.1]] as const) { c.beginPath(); c.moveTo(a, -0.02); c.quadraticCurveTo(a - 0.01, 0.1, b, 0.2); c.stroke(); }
    c.strokeStyle = 'rgba(168,164,190,.5)'; c.lineWidth = 0.008; c.beginPath(); c.moveTo(-0.045, -0.225); c.bezierCurveTo(-0.13, -0.18, -0.14, -0.02, -0.165, 0.14); c.stroke();
    // Hood opening with a pair of cold glints.
    c.fillStyle = '#07060b'; c.beginPath(); c.ellipse(-0.01, -0.12, 0.062, 0.078, 0, 0, 7); c.fill();
    c.strokeStyle = '#6a647c'; c.lineWidth = 0.012; c.beginPath(); c.ellipse(-0.01, -0.12, 0.066, 0.083, 0, 2.6, 6.0); c.stroke();
    c.fillStyle = '#c9f0e2'; for (const x of [-0.034, 0.012]) { c.beginPath(); c.ellipse(x, -0.118, 0.0095, 0.006, 0, 0, 7); c.fill(); }
    // Shuttered lantern.
    c.strokeStyle = '#1c1820'; c.lineWidth = 0.01; c.beginPath(); c.moveTo(-0.11, 0.0); c.lineTo(-0.18, 0.05); c.stroke();
    const g = c.createRadialGradient(-0.185, 0.09, 0, -0.185, 0.09, 0.11);
    g.addColorStop(0, 'rgba(160,240,205,.75)'); g.addColorStop(1, 'rgba(90,200,170,0)');
    c.fillStyle = g; c.beginPath(); c.arc(-0.185, 0.09, 0.11, 0, 7); c.fill();
    c.fillStyle = '#1c1a1f'; c.fillRect(-0.21, 0.055, 0.05, 0.07); c.fillStyle = '#c6f7df'; c.fillRect(-0.199, 0.067, 0.028, 0.045);
  });
}

/** Pier, boat and trade sign. `dx, dy` points out to sea; the origin is the middle of the coastal edge. */
export function harbourSprite(trade: Trade, rate: number, dx: number, dy: number, px: number) {
  return sheet(SIZE.harbour, SIZE.harbour, px, (c) => {
    const rnd = stream(Math.round((dx + 2) * 100 + dy * 1000) + rate);
    const tx = -dy, ty = dx; // along the coast
    const planks = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len, n = Math.round(len / 0.036);
      shadow(c, 0.03, 0.035, 0.045, 0.7, () => { c.fillStyle = '#3a2c1f'; poly(c, [x0 - uy * w, y0 + ux * w], [x1 - uy * w, y1 + ux * w], [x1 + uy * w, y1 - ux * w], [x0 + uy * w, y0 - ux * w]); c.fill(); });
      for (let i = 0; i < n; i++) {
        const a = (i * len) / n, b = a + len / n - 0.006, k = w * (0.95 + rnd() * 0.16), l = 38 + rnd() * 16;
        c.fillStyle = `hsl(${28 + rnd() * 8},${22 + rnd() * 8}%,${l}%)`;
        poly(c, [x0 + ux * a - uy * k, y0 + uy * a + ux * k], [x0 + ux * b - uy * k, y0 + uy * b + ux * k], [x0 + ux * b + uy * k, y0 + uy * b - ux * k], [x0 + ux * a + uy * k, y0 + uy * a - ux * k]); c.fill();
      }
    };
    const hub = 0.4;
    for (const s of [-1, 1]) planks(tx * s * 0.46 + dx * 0.04, ty * s * 0.46 + dy * 0.04, tx * s * 0.06 + dx * hub, ty * s * 0.06 + dy * hub, 0.034);
    planks(dx * (hub - 0.05), dy * (hub - 0.05), dx * 0.82, dy * 0.82, 0.075);
    // A moored boat beside the pier.
    c.save(); c.translate(dx * 0.66 + tx * 0.24, dy * 0.66 + ty * 0.24); c.rotate(Math.atan2(dy, dx) + 0.12);
    const hull = (k: number) => { c.beginPath(); c.moveTo(-0.15 * k, -0.05 * k); c.quadraticCurveTo(0.06 * k, -0.085 * k, 0.19 * k, 0); c.quadraticCurveTo(0.06 * k, 0.085 * k, -0.15 * k, 0.05 * k); c.closePath(); };
    shadow(c, 0.03, 0.03, 0.04, 0.8, () => { c.fillStyle = '#4d3522'; hull(1); c.fill(); });
    c.fillStyle = '#8d6a45'; hull(0.88); c.fill(); c.fillStyle = '#3b2818'; hull(0.68); c.fill();
    c.fillStyle = '#a3805a'; for (const x of [-0.07, 0.0, 0.07]) c.fillRect(x, -0.045, 0.02, 0.09);
    c.restore();
    for (const s of [-1, 1]) lantern(c, dx * 0.78 + tx * s * 0.075, dy * 0.78 + ty * s * 0.075, 0.012);
    // Sign: resource icon above the rate, always upright.
    const sx = dx * 0.6, sy = dy * 0.6, general = trade === 'general';
    shadow(c, 0.04, 0.03, 0.04, 0.85, () => { c.fillStyle = '#2f2318'; c.beginPath(); c.arc(sx, sy, 0.225, 0, 7); c.fill(); });
    const g = c.createLinearGradient(sx - 0.18, sy - 0.18, sx + 0.18, sy + 0.18);
    g.addColorStop(0, '#f1e5ca'); g.addColorStop(1, '#b29b74');
    c.fillStyle = g; c.beginPath(); c.arc(sx, sy, 0.203, 0, 7); c.fill();
    c.strokeStyle = general ? '#5c6b72' : RESOURCE_TINT[trade as 'ore']; c.lineWidth = 0.024; c.beginPath(); c.arc(sx, sy, 0.195, 0, 7); c.stroke();
    if (!general) {
      paintResource(c, trade as 'ore', sx, sy - 0.035, 0.24);
    }
    c.save(); c.translate(sx, sy); c.scale(0.01, 0.01); c.textAlign = 'center'; c.font = `700 ${general ? 16 : 10.6}px ${SERIF}`; c.fillStyle = '#33261a';
    c.fillText(`${rate}:1`, 0, general ? 5.6 : 16.2); c.restore();
  });
}

const radial = (size: number, px: number, stops: [number, string][]) => sheet(size, size, px, (c) => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, size / 2);
  for (const [o, s] of stops) g.addColorStop(o, s);
  c.fillStyle = g; c.fillRect(-size / 2, -size / 2, size, size);
});
export const glowSprite = (px: number) => radial(SIZE.glow, px, [[0, 'rgba(255,196,110,.55)'], [0.35, 'rgba(255,164,70,.2)'], [1, 'rgba(255,140,50,0)']]);
export const puffSprite = (px: number) => radial(0.4, px, [[0, 'rgba(226,208,176,.75)'], [0.5, 'rgba(206,186,152,.32)'], [1, 'rgba(200,180,140,0)']]);
export const sparkSprite = (px: number) => sheet(0.3, 0.3, px, (c) => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 0.1); g.addColorStop(0, 'rgba(255,250,230,1)'); g.addColorStop(0.25, 'rgba(255,220,150,.55)'); g.addColorStop(1, 'rgba(255,200,120,0)');
  c.fillStyle = g; c.fillRect(-0.15, -0.15, 0.3, 0.3);
  c.fillStyle = 'rgba(255,248,225,.9)'; poly(c, [0, -0.14], [0.008, 0], [0, 0.14], [-0.008, 0]); c.fill(); poly(c, [-0.14, 0], [0, 0.008], [0.14, 0], [0, -0.008]); c.fill();
});
/** Target for corners. */
export const ringSprite = (px: number) => sheet(SIZE.ring, SIZE.ring, px, (c) => {
  const g = c.createRadialGradient(0, 0, 0.05, 0, 0, 0.27); g.addColorStop(0, 'rgba(255,214,120,.95)'); g.addColorStop(0.5, 'rgba(255,190,90,.42)'); g.addColorStop(1, 'rgba(255,180,80,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 0.27, 0, 7); c.fill();
  c.strokeStyle = 'rgba(30,18,6,.75)'; c.lineWidth = 0.05; c.beginPath(); c.arc(0, 0, 0.125, 0, 7); c.stroke();
  c.strokeStyle = '#fff3cc'; c.lineWidth = 0.036; c.beginPath(); c.arc(0, 0, 0.125, 0, 7); c.stroke();
});
/** Target for edges, along the x axis. */
export const barSprite = (px: number) => sheet(SIZE.bar, 0.4, px, (c) => {
  shadow(c, 0.08, 0, 0, 0, () => {});
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(255,196,96,.3)'; c.lineWidth = 0.24; c.beginPath(); c.moveTo(-0.26, 0); c.lineTo(0.26, 0); c.stroke();
  c.strokeStyle = 'rgba(30,18,6,.75)'; c.lineWidth = 0.14; c.stroke();
  c.strokeStyle = '#fff0c2'; c.lineWidth = 0.1; c.stroke();
  c.strokeStyle = 'rgba(94,66,30,.95)'; c.lineWidth = 0.055; c.stroke();
});
const hexPath = (c: C2, r: number) => poly(c, ...Array.from({ length: 6 }, (_, i): [number, number] => [Math.sin(i * Math.PI / 3) * r, -Math.cos(i * Math.PI / 3) * r]));
export const hexGlow = (px: number) => sheet(2.1, 2.1, px, (c) => {
  c.fillStyle = 'rgba(255,214,130,.16)'; hexPath(c, 0.93); c.fill();
  c.strokeStyle = 'rgba(40,24,8,.6)'; c.lineWidth = 0.08; hexPath(c, 0.9); c.stroke();
  c.strokeStyle = '#ffe6a8'; c.lineWidth = 0.04; c.stroke();
});
/** Laid over the tile the Robber blocks: cold, dark and hatched, so it reads without colour. */
export const hexDim = (px: number) => sheet(2.1, 2.1, px, (c) => {
  hexPath(c, 0.95); c.save(); c.clip();
  c.fillStyle = 'rgba(8,13,24,.46)'; c.fillRect(-1.05, -1.05, 2.1, 2.1);
  c.strokeStyle = 'rgba(3,6,12,.42)'; c.lineWidth = 0.05;
  for (let i = -2.2; i < 2.2; i += 0.17) { c.beginPath(); c.moveTo(i, -1.05); c.lineTo(i + 1.2, 1.05); c.stroke(); }
  c.restore();
  c.strokeStyle = 'rgba(150,205,196,.45)'; c.lineWidth = 0.022; c.setLineDash([0.07, 0.05]); hexPath(c, 0.9); c.stroke();
});
