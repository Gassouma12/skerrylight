/** Board pieces drawn once at load. All share the light from the upper left. */
import { pips } from '@engine';
import type { Trade } from '@engine';
import { COLOURS, EMBLEMS, RESOURCE_GLYPH, RESOURCE_TINT, paintGlyph } from './glyphs.ts';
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

/** A house seen from above with a sliver of its lamplit front. (x,y) is the middle of the roof. */
function house(c: C2, x: number, y: number, w: number, h: number, col: string, rnd: () => number, o: { wall?: number; windows?: number } = {}): void {
  const wall = o.wall ?? 0.05;
  const l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2;
  shadow(c, 0.03, 0.045, 0.05, 0.75, () => { c.fillStyle = '#4a3a2c'; c.fillRect(l + 0.008, t + 0.02, w - 0.016, h + wall - 0.02); });
  const g = c.createLinearGradient(0, b, 0, b + wall);
  g.addColorStop(0, '#2c2119'); g.addColorStop(0.35, '#6d553e'); g.addColorStop(1, '#8a6e50');
  c.fillStyle = g; c.fillRect(l + 0.008, b - 0.004, w - 0.016, wall);
  const n = o.windows ?? 3;
  for (let i = 0; i < n; i++) {
    const wx = l + (w * (i + 0.5)) / n;
    c.fillStyle = 'rgba(255,176,74,.35)'; c.fillRect(wx - 0.022, b + wall * 0.16, 0.044, wall * 0.74);
    c.fillStyle = '#ffd98a'; c.fillRect(wx - 0.014, b + wall * 0.28, 0.028, wall * 0.5);
    c.fillStyle = '#6b4320'; c.fillRect(wx - 0.0016, b + wall * 0.28, 0.0032, wall * 0.5);
  }
  // Two roof slopes meeting at a ridge.
  const slope = (y0: number, y1: number, k: number) => {
    const s = c.createLinearGradient(l, y0, r, y1);
    s.addColorStop(0, tone(col, k + 0.16)); s.addColorStop(1, tone(col, k - 0.14));
    c.fillStyle = s; c.fillRect(l - 0.012, y0, w + 0.024, y1 - y0);
    const rows = Math.max(3, Math.round((y1 - y0) / 0.018));
    for (let i = 0; i < rows; i++) {
      const yy = y0 + ((i + 1) * (y1 - y0)) / rows;
      c.fillStyle = 'rgba(0,0,0,.26)'; c.fillRect(l - 0.012, yy - 0.0035, w + 0.024, 0.0035);
      for (let xx = l - 0.012 + rnd() * 0.02; xx < r; xx += 0.018 + rnd() * 0.012) {
        c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.13)';
        c.fillRect(xx, yy - (y1 - y0) / rows, 0.013, (y1 - y0) / rows - 0.003);
      }
    }
  };
  slope(t, y, 0.12); slope(y, b, -0.2);
  c.fillStyle = tone(col, 0.5); c.fillRect(l - 0.014, y - 0.006, w + 0.028, 0.009);
  c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(l - 0.012, b - 0.004, w + 0.024, 0.006);
}
function chimney(c: C2, x: number, y: number) {
  shadow(c, 0.012, 0.03, 0.032, 0.7, () => { c.fillStyle = '#7d7468'; c.fillRect(x - 0.02, y - 0.02, 0.04, 0.04); });
  c.fillStyle = '#a49a8b'; c.fillRect(x - 0.02, y - 0.02, 0.04, 0.007); c.fillRect(x - 0.02, y - 0.02, 0.007, 0.04);
  c.fillStyle = '#1a1512'; c.fillRect(x - 0.01, y - 0.01, 0.02, 0.02);
}
function plaque(c: C2, x: number, y: number, r: number, colour: number) {
  const k = COLOURS[colour]!;
  shadow(c, 0.012, 0.01, 0.014, 0.8, () => { c.fillStyle = k.dark; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); });
  c.strokeStyle = '#f4dfae'; c.lineWidth = r * 0.14; c.beginPath(); c.arc(x, y, r * 0.93, 0, 7); c.stroke();
  paintGlyph(c, EMBLEMS[colour]!, x, y, r * 1.35, '#fff6de', k.dark);
}
/** Trodden ground with lamplight spilling onto it. */
function yard(c: C2, r: number, rnd: () => number) {
  const g = c.createRadialGradient(0, 0.05, r * 0.2, 0, 0.03, r);
  g.addColorStop(0, 'rgba(120,96,66,.95)'); g.addColorStop(0.7, 'rgba(92,74,52,.85)'); g.addColorStop(1, 'rgba(70,56,40,0)');
  c.fillStyle = g; c.beginPath();
  for (let i = 0; i <= 24; i++) { const a = i * 0.2618, k = r * (0.92 + 0.08 * rnd()); c.lineTo(Math.cos(a) * k, Math.sin(a) * k * 0.95 + 0.02); }
  c.fill();
}
const lantern = (c: C2, x: number, y: number, r: number) => {
  const g = c.createRadialGradient(x, y, 0, x, y, r * 4);
  g.addColorStop(0, 'rgba(255,205,120,.85)'); g.addColorStop(1, 'rgba(255,170,70,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 4, 0, 7); c.fill();
  c.fillStyle = '#fff1c4'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
};

export const SIZE = { settlement: 0.66, city: 0.9, road: 1, robber: 0.8, token: 0.6, harbour: 2, glow: 1, ring: 0.6, bar: 1 } as const;

export function settlementSprite(colour: number, px: number) {
  return sheet(SIZE.settlement, SIZE.settlement, px, (c) => {
    const rnd = stream(colour + 5), col = COLOURS[colour]!.hex;
    yard(c, 0.27, rnd);
    house(c, 0.075, -0.06, 0.16, 0.13, tone2(col), rnd, { wall: 0.045, windows: 2 });
    house(c, -0.03, 0.03, 0.27, 0.17, col, rnd, { wall: 0.06, windows: 4 });
    chimney(c, -0.12, -0.02);
    plaque(c, 0.0, 0.03, 0.058, colour);
    lantern(c, 0.155, 0.135, 0.012);
  });
}
const tone2 = (hex: string) => { const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(tone(hex, -0.14))!; return `#${[1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, '0')).join('')}`; };

export function citySprite(colour: number, px: number) {
  return sheet(SIZE.city, SIZE.city, px, (c) => {
    const rnd = stream(colour + 77), k = COLOURS[colour]!, col = k.hex;
    yard(c, 0.4, rnd);
    // Curtain wall with corner drums.
    const N = 8, R = 0.31, pt = (i: number): [number, number] => [Math.cos((i + 0.5) * Math.PI / 4) * R, Math.sin((i + 0.5) * Math.PI / 4) * R * 0.94 + 0.02];
    shadow(c, 0.03, 0.05, 0.055, 0.8, () => { c.strokeStyle = '#6f685d'; c.lineWidth = 0.05; poly(c, ...Array.from({ length: N }, (_, i) => pt(i))); c.stroke(); });
    c.strokeStyle = '#b3a996'; c.lineWidth = 0.034; poly(c, ...Array.from({ length: N }, (_, i) => pt(i))); c.stroke();
    c.strokeStyle = '#5a5349'; c.lineWidth = 0.034; c.setLineDash([0.006, 0.026]); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#5f5542'; poly(c, ...Array.from({ length: N }, (_, i) => { const p = pt(i); return [p[0] * 0.92, (p[1] - 0.02) * 0.92 + 0.02] as [number, number]; })); c.fill();
    house(c, -0.15, -0.12, 0.16, 0.12, col, rnd, { wall: 0.045, windows: 2 });
    house(c, 0.16, -0.1, 0.15, 0.12, tone2(col), rnd, { wall: 0.045, windows: 2 });
    house(c, -0.155, 0.09, 0.17, 0.13, tone2(col), rnd, { wall: 0.05, windows: 3 });
    house(c, 0.165, 0.1, 0.15, 0.13, col, rnd, { wall: 0.05, windows: 2 });
    for (let i = 0; i < N; i++) {
      const [x, y] = pt(i);
      shadow(c, 0.02, 0.028, 0.03, 0.8, () => { c.fillStyle = '#8f8676'; c.beginPath(); c.arc(x, y, 0.04, 0, 7); c.fill(); });
      const g = c.createRadialGradient(x - 0.015, y - 0.018, 0, x, y, 0.042);
      g.addColorStop(0, k.light); g.addColorStop(0.6, col); g.addColorStop(1, k.dark);
      c.fillStyle = g; c.beginPath(); c.arc(x, y, 0.033, 0, 7); c.fill();
    }
    // Keep: a tall drum with a conical roof, so it throws the longest shadow.
    shadow(c, 0.035, 0.11, 0.12, 0.8, () => { c.fillStyle = '#7b7264'; c.beginPath(); c.arc(0, 0.03, 0.125, 0, 7); c.fill(); });
    const w = c.createLinearGradient(-0.12, 0, 0.12, 0.05);
    w.addColorStop(0, '#c9bea8'); w.addColorStop(1, '#6b6255');
    c.fillStyle = w; c.beginPath(); c.arc(0, 0.035, 0.125, 0, 7); c.fill();
    for (const a of [0.7, 1.25, 1.85, 2.4]) { c.fillStyle = '#ffd58a'; c.save(); c.translate(Math.cos(a) * 0.112, 0.035 + Math.sin(a) * 0.112); c.rotate(a); c.fillRect(-0.007, -0.011, 0.014, 0.022); c.restore(); }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283, b = a + 0.53, m = a + 0.26;
      const lit = -Math.cos(m) * 0.56 - Math.sin(m) * 0.6;
      c.fillStyle = tone(col, lit * 0.42); poly(c, [0, 0], [Math.cos(a) * 0.112, Math.sin(a) * 0.112], [Math.cos(b) * 0.112, Math.sin(b) * 0.112]); c.fill();
    }
    plaque(c, 0, 0, 0.068, colour);
    lantern(c, -0.045, 0.31, 0.013); lantern(c, 0.045, 0.31, 0.013);
  });
}

/** `angle` in radians. Drawn per direction so the light never rotates with the piece. */
export function roadSprite(colour: number, angle: number, px: number) {
  return sheet(SIZE.road, SIZE.road, px, (c) => {
    const k = COLOURS[colour]!, rnd = stream(colour * 13 + Math.round(angle * 10));
    const L = 0.35, W = 0.062, ca = Math.cos(angle), sa = Math.sin(angle);
    const at = (u: number, v: number): [number, number] => [u * ca - v * sa, u * sa + v * ca];
    const bar = (u0: number, u1: number, v0: number, v1: number) => poly(c, at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1));
    shadow(c, 0.028, 0.026, 0.032, 0.85, () => { c.fillStyle = k.dark; bar(-L, L, -W - 0.014, W + 0.014); c.fill(); });
    const n = 15;
    for (let i = 0; i < n; i++) {
      const u0 = -L + (i * 2 * L) / n, u1 = u0 + (2 * L) / n - 0.006, j = (rnd() - 0.5) * 0.012;
      c.fillStyle = tone(k.hex, (rnd() - 0.5) * 0.28 + 0.02); bar(u0, u1, -W + j, W + j); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 0.003; c.beginPath(); c.moveTo(...at((u0 + u1) / 2, -W * 0.8)); c.lineTo(...at((u0 + u1) / 2 + 0.004, W * 0.8)); c.stroke();
    }
    // Side rails: the one facing the light is bright.
    for (const side of [-1, 1]) {
      const [nx, ny] = [-sa * side, ca * side];
      const lit = -nx * 0.56 - ny * 0.6;
      c.strokeStyle = tone(k.hex, lit > 0 ? 0.5 : -0.42); c.lineWidth = 0.017; c.lineCap = 'round';
      c.beginPath(); c.moveTo(...at(-L, W * side)); c.lineTo(...at(L, W * side)); c.stroke();
    }
    for (const u of [-L + 0.035, L - 0.035]) {
      const [x, y] = at(u, 0);
      shadow(c, 0.01, 0.014, 0.016, 0.7, () => { c.fillStyle = k.dark; c.beginPath(); c.arc(x, y, 0.024, 0, 7); c.fill(); });
      lantern(c, x, y, 0.01);
    }
    plaque(c, 0, 0, 0.054, colour);
  });
}

export function tokenSprite(n: number, px: number) {
  return sheet(SIZE.token, SIZE.token, px, (c) => {
    const rnd = stream(n * 101 + 3), R = 0.225, hot = n === 6 || n === 8;
    const rim = () => { c.beginPath(); for (let i = 0; i <= 48; i++) { const a = i * 0.1309; const k = R * (1 + 0.018 * Math.sin(a * 5 + n) + 0.012 * Math.sin(a * 11 + n * 2)); c.lineTo(Math.cos(a) * k, Math.sin(a) * k); } c.closePath(); };
    shadow(c, 0.035, 0.03, 0.04, 0.85, () => { c.fillStyle = '#4b3824'; rim(); c.fill(); });
    const g = c.createLinearGradient(-R, -R, R, R);
    g.addColorStop(0, '#efe0c0'); g.addColorStop(0.5, '#cdb68e'); g.addColorStop(1, '#8d7450');
    c.save(); c.scale(0.94, 0.94); c.fillStyle = g; rim(); c.fill(); c.clip();
    for (let i = 0; i < 15; i++) {
      c.strokeStyle = `rgba(88,62,34,${0.1 + rnd() * 0.16})`; c.lineWidth = 0.002 + rnd() * 0.004;
      c.beginPath(); c.ellipse(-0.05 + rnd() * 0.01, 0.03, 0.02 + i * 0.021, 0.016 + i * 0.019, 0.5, 0, 7); c.stroke();
    }
    for (let i = 0; i < 5; i++) { const a = rnd() * 6.28; c.strokeStyle = 'rgba(60,40,20,.3)'; c.lineWidth = 0.003; c.beginPath(); c.moveTo(Math.cos(a) * R, Math.sin(a) * R); c.lineTo(Math.cos(a + 0.1) * R * 0.72, Math.sin(a + 0.1) * R * 0.72); c.stroke(); }
    c.restore();
    c.strokeStyle = 'rgba(255,246,220,.55)'; c.lineWidth = 0.008; c.beginPath(); c.arc(0, 0, R * 0.9, 2.6, 5.2); c.stroke();
    c.strokeStyle = 'rgba(50,32,16,.5)'; c.beginPath(); c.arc(0, 0, R * 0.9, -0.5, 2.1); c.stroke();
    // Carving: a light lower lip under a dark cut.
    const ink = hot ? '#a02c12' : '#33261a';
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.save(); c.scale(0.01, 0.01); c.font = `700 ${n > 9 ? 21 : 23}px ${SERIF}`;
    c.fillStyle = 'rgba(255,248,226,.75)'; c.fillText(String(n), 0.8, 5.4); c.fillStyle = ink; c.fillText(String(n), 0, 4.6); c.restore();
    const p = pips(n);
    for (let i = 0; i < p; i++) {
      const x = (i - (p - 1) / 2) * 0.041, y = 0.112;
      c.fillStyle = 'rgba(255,248,226,.8)'; c.beginPath(); c.arc(x + 0.004, y + 0.005, 0.014, 0, 7); c.fill();
      c.fillStyle = ink; c.beginPath(); c.arc(x, y, 0.0135, 0, 7); c.fill();
    }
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
      paintGlyph(c, RESOURCE_GLYPH[trade as 'ore'], sx, sy - 0.045, 0.2, '#3a2a1a', '#dccba6');
    }
    c.save(); c.translate(sx, sy); c.scale(0.01, 0.01); c.textAlign = 'center'; c.font = `700 ${general ? 16 : 10.6}px ${SERIF}`; c.fillStyle = '#33261a';
    c.fillText(`${rate}:1`, 0, general ? 5.6 : 14.2); c.restore();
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
  c.fillStyle = 'rgba(8,13,24,.6)'; c.fillRect(-1.05, -1.05, 2.1, 2.1);
  c.strokeStyle = 'rgba(3,6,12,.42)'; c.lineWidth = 0.05;
  for (let i = -2.2; i < 2.2; i += 0.17) { c.beginPath(); c.moveTo(i, -1.05); c.lineTo(i + 1.2, 1.05); c.stroke(); }
  c.restore();
  c.strokeStyle = 'rgba(150,205,196,.45)'; c.lineWidth = 0.022; c.setLineDash([0.07, 0.05]); hexPath(c, 0.9); c.stroke();
});
