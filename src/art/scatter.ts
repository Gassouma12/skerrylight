/** Individually drawn scenery: trees, sheep, walls, hay, boulders. Same light as the terrain. */
import { stream } from './noise.ts';
import { Locator } from './terrain.ts';
import type { BakeTile, Land, Region } from './terrain.ts';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
interface Item { x: number; y: number; r: number; draw: (c: Ctx, x: number, y: number, r: number, rnd: () => number) => void }

const CLEAR = 0.3;
const SHADOW = 'rgba(9,14,22,0.42)';

const blob = (c: Ctx, x: number, y: number, r: number, n: number, rnd: () => number, rough: number, squash = 1) => {
  c.beginPath();
  const a0 = rnd() * 6.283;
  for (let i = 0; i <= n; i++) {
    const a = a0 + (i % n) * (6.283 / n);
    const k = r * (1 - rough * ((i % n) * 7919 % 11) / 11);
    const px = x + Math.cos(a) * k, py = y + Math.sin(a) * k * squash;
    if (i) c.lineTo(px, py); else c.moveTo(px, py);
  }
  c.closePath();
};

function pine(c: Ctx, x: number, y: number, r: number, rnd: () => number): void {
  const hue = 92 + rnd() * 44, sat = 17 + rnd() * 15, base = 9 + rnd() * 7;
  const star = (cx: number, cy: number, rad: number, n: number, turn: number) => {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = turn + (i * Math.PI) / n;
      const k = i % 2 ? rad * 0.56 : rad * (0.9 + 0.1 * Math.sin(i * 5.1 + turn * 9));
      c.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k);
    }
    c.closePath();
  };
  const turn = rnd() * 6.283, n = 8 + Math.floor(rnd() * 4);
  c.fillStyle = SHADOW;
  star(x + r * 0.62, y + r * 0.68, r * 0.98, n, turn); c.fill();
  star(x + r * 0.95, y + r * 1.05, r * 0.55, n, turn); c.fill();
  const layers = 5;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    // Upper whorls lean towards the viewer's light, giving the cone some height.
    const cx = x - r * 0.2 * t, cy = y - r * 0.24 * t, rad = r * (1 - 0.8 * t);
    const g = c.createLinearGradient(cx - rad, cy - rad, cx + rad * 0.8, cy + rad * 0.8);
    g.addColorStop(0, `hsl(${hue - 26},${sat + 14}%,${base + 17 + t * 17}%)`);
    g.addColorStop(0.5, `hsl(${hue - 6},${sat + 5}%,${base + 6 + t * 9}%)`);
    g.addColorStop(1, `hsl(${hue + 14},${sat}%,${base - 3 + t * 5}%)`);
    c.fillStyle = g;
    star(cx, cy, rad, n - Math.floor(t * 3), turn + i * 0.35);
    c.fill();
  }
}

function broadleaf(c: Ctx, x: number, y: number, r: number, rnd: () => number): void {
  const hue = 62 + rnd() * 40;
  c.fillStyle = SHADOW; blob(c, x + r * 0.5, y + r * 0.55, r, 14, rnd, 0.18); c.fill();
  for (let i = 0; i < 11; i++) {
    const a = rnd() * 6.283, d = r * 0.6 * Math.sqrt(rnd());
    const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d, lit = (-(cx - x) - (cy - y)) / r;
    c.fillStyle = `hsl(${hue},${38 + rnd() * 10}%,${24 + lit * 11 + rnd() * 6}%)`;
    c.beginPath(); c.arc(cx, cy, r * (0.34 + rnd() * 0.16), 0, 7); c.fill();
  }
}

function sheep(c: Ctx, x: number, y: number, r: number, rnd: () => number): void {
  const a = rnd() * 6.283, ca = Math.cos(a), sa = Math.sin(a);
  c.fillStyle = SHADOW; c.beginPath(); c.ellipse(x + r * 0.45, y + r * 0.5, r * 1.15, r * 0.8, a, 0, 7); c.fill();
  const hx = x + ca * r * 1.42, hy = y + sa * r * 1.42;
  c.fillStyle = '#2c2521'; c.beginPath(); c.ellipse(hx, hy, r * 0.44, r * 0.3, a, 0, 7); c.fill();
  c.beginPath(); c.ellipse(hx - ca * r * 0.12 - sa * r * 0.3, hy - sa * r * 0.12 + ca * r * 0.3, r * 0.2, r * 0.1, a + 1.2, 0, 7);
  c.ellipse(hx - ca * r * 0.12 + sa * r * 0.3, hy - sa * r * 0.12 - ca * r * 0.3, r * 0.2, r * 0.1, a - 1.2, 0, 7); c.fill();
  for (let i = 0; i < 9; i++) {
    const t = (i / 8 - 0.5) * 1.5, s = (i % 3 - 1) * 0.36;
    const cx = x + ca * t * r - sa * s * r, cy = y + sa * t * r + ca * s * r;
    const l = 82 + (-(cx - x) - (cy - y)) / r * 11;
    c.fillStyle = `hsl(40,30%,${l}%)`;
    c.beginPath(); c.arc(cx, cy, r * 0.4, 0, 7); c.fill();
  }
  c.fillStyle = 'rgba(255,252,240,.6)'; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.3, r * 0.34, 0, 7); c.fill();
}

function boulder(tone: string): Item['draw'] {
  const [h, s] = tone.split(',');
  return (c, x, y, r, rnd) => {
    c.fillStyle = SHADOW; blob(c, x + r * 0.45, y + r * 0.5, r, 7, rnd, 0.25); c.fill();
    const g = c.createLinearGradient(x - r, y - r, x + r * 0.7, y + r * 0.8);
    const l = 50 + rnd() * 10;
    g.addColorStop(0, `hsl(${h},${s}%,${l + 24}%)`); g.addColorStop(0.45, `hsl(${h},${s}%,${l}%)`); g.addColorStop(1, `hsl(${h},${s}%,${l - 28}%)`);
    c.fillStyle = g; blob(c, x, y, r, 7, rnd, 0.25); c.fill();
  };
}

function shrub(hue: number): Item['draw'] {
  return (c, x, y, r, rnd) => {
    c.fillStyle = SHADOW; c.beginPath(); c.arc(x + r * 0.4, y + r * 0.45, r, 0, 7); c.fill();
    for (let i = 0; i < 6; i++) {
      const a = rnd() * 6.283, cx = x + Math.cos(a) * r * 0.45, cy = y + Math.sin(a) * r * 0.45;
      c.fillStyle = `hsl(${hue + rnd() * 16},32%,${27 - ((cx - x) + (cy - y)) / r * 10}%)`;
      c.beginPath(); c.arc(cx, cy, r * 0.5, 0, 7); c.fill();
    }
  };
}

function stook(c: Ctx, x: number, y: number, r: number, rnd: () => number): void {
  c.fillStyle = SHADOW; c.beginPath(); c.ellipse(x + r * 0.55, y + r * 0.6, r * 1.05, r * 0.95, 0, 0, 7); c.fill();
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffe9a6'); g.addColorStop(0.5, '#dba53f'); g.addColorStop(1, '#7d541b');
  c.fillStyle = g; blob(c, x, y, r, 16, rnd, 0.14); c.fill();
  c.strokeStyle = 'rgba(94,58,16,.55)'; c.lineWidth = r * 0.07;
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + rnd() * 0.2;
    c.beginPath(); c.moveTo(x - r * 0.12, y - r * 0.14); c.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85); c.stroke();
  }
}

function brickStack(c: Ctx, x: number, y: number, r: number, rnd: () => number): void {
  const a = Math.round(rnd() * 3) * 0.4 - 0.5;
  c.save(); c.translate(x, y);
  c.fillStyle = SHADOW; c.translate(r * 0.4, r * 0.45); c.rotate(a); c.fillRect(-r, -r * 0.7, r * 2, r * 1.4); c.rotate(-a); c.translate(-r * 0.4, -r * 0.45);
  c.rotate(a);
  c.fillStyle = '#5b281a'; c.fillRect(-r, -r * 0.7, r * 2, r * 1.4);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    c.fillStyle = `hsl(${14 + rnd() * 8},${52 + rnd() * 10}%,${44 + rnd() * 14 - i * 3}%)`;
    c.fillRect(-r * 0.94 + i * r * 0.49, -r * 0.64 + j * r * 0.45, r * 0.42, r * 0.38);
  }
  c.restore();
}

function driftwood(c: Ctx, x: number, y: number, r: number, rnd: () => number): void {
  const a = rnd() * 3.14, bend = (rnd() - 0.5) * r;
  const line = (dx: number, dy: number, w: number, col: string) => {
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - Math.cos(a) * r + dx, y - Math.sin(a) * r + dy);
    c.quadraticCurveTo(x + bend + dx, y + bend + dy, x + Math.cos(a) * r + dx, y + Math.sin(a) * r + dy); c.stroke();
  };
  line(r * 0.14, r * 0.16, r * 0.26, SHADOW); line(0, 0, r * 0.24, '#8d7a62'); line(-r * 0.04, -r * 0.05, r * 0.1, '#d8c9ae');
}

const depthIn = (dx: number, dy: number) =>
  Math.sqrt(3) / 2 - Math.max(Math.abs(dx), Math.abs(dx * 0.5 + dy * 0.8660254), Math.abs(dx * 0.5 - dy * 0.8660254));

function itemsFor(t: BakeTile, clear: number): Item[] {
  const rnd = stream(t.seed);
  const items: Item[] = [];
  /** Tries to place an item without crowding the token, the borders or its neighbours. */
  const place = (count: number, rMin: number, rMax: number, gap: number, margin: number, draw: Item['draw'], near?: { x: number; y: number; d: number }) => {
    for (let n = 0, tries = 0; n < count && tries < count * 14; tries++) {
      const r = rMin + rnd() * (rMax - rMin);
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * (near?.d ?? 0.95);
      const dx = (near?.x ?? 0) + Math.cos(a) * d, dy = (near?.y ?? 0) + Math.sin(a) * d;
      if (depthIn(dx, dy) < margin + r * 0.6 || Math.hypot(dx, dy) < clear + r) continue;
      if (items.some((o) => Math.hypot(o.x - t.x - dx, o.y - t.y - dy) < (o.r + r) * gap)) continue;
      items.push({ x: t.x + dx, y: t.y + dy, r, draw });
      n++;
    }
  };
  const spot = () => { const a = rnd() * 6.283; return { x: Math.cos(a) * 0.55, y: Math.sin(a) * 0.55, d: 0.24 }; };
  switch (t.terrain) {
    case 'forest':
      place(15, 0.1, 0.135, 0.68, 0.09, pine);
      place(80, 0.05, 0.09, 0.56, 0.06, pine);
      place(5, 0.018, 0.03, 1, 0.1, boulder('90,6'));
      break;
    case 'meadow':
      place(2, 0.055, 0.08, 1.1, 0.12, broadleaf);
      for (let i = 0; i < 2; i++) place(4, 0.034, 0.04, 1.4, 0.12, sheep, spot());
      place(2, 0.03, 0.036, 1.3, 0.12, sheep);
      place(5, 0.012, 0.024, 1.4, 0.1, boulder('60,8'));
      place(4, 0.02, 0.032, 1.2, 0.1, shrub(80));
      break;
    case 'fields':
      place(6, 0.032, 0.042, 1.25, 0.12, stook);
      place(2, 0.05, 0.065, 1.2, 0.1, broadleaf);
      break;
    case 'hills':
      place(3, 0.035, 0.045, 1.4, 0.14, brickStack);
      place(9, 0.018, 0.036, 1.1, 0.1, shrub(70));
      place(7, 0.012, 0.028, 1.1, 0.1, boulder('18,34'));
      break;
    case 'mountains':
      place(8, 0.035, 0.055, 0.8, 0.07, pine, undefined);
      place(12, 0.014, 0.034, 1, 0.08, boulder('210,5'));
      break;
    default:
      place(6, 0.014, 0.032, 1.2, 0.12, boulder('30,24'));
      place(3, 0.05, 0.08, 1.4, 0.14, driftwood);
      place(4, 0.014, 0.024, 1.3, 0.12, shrub(48));
  }
  return items.sort((a, b) => a.y - b.y);
}

/** Draws ground detail and scenery over a baked terrain region. */
export function drawScatter(c: Ctx, land: Land, region: Region): void {
  const { ppu } = region;
  const X = (x: number) => (x - region.x) * ppu, Y = (y: number) => (y - region.y) * ppu;
  const seen = (x: number, y: number, r: number) =>
    x + r > region.x && x - r < region.x + region.w && y + r > region.y && y - r < region.y + region.h;

  for (const t of land.tiles) {
    if (!seen(t.x, t.y, 1.15)) continue;
    const rnd = stream(t.seed ^ 0xbeef);
    if (t.terrain === 'meadow') {
      // Wildflowers in drifts.
      for (let k = 0; k < 7; k++) {
        const a = rnd() * 6.283, d = 0.3 + rnd() * 0.4, cx = t.x + Math.cos(a) * d, cy = t.y + Math.sin(a) * d;
        const col = ['#fff3cf', '#f4c44e', '#d98bb0', '#e9e4ff'][Math.floor(rnd() * 4)]!;
        for (let i = 0; i < 26; i++) {
          const b = rnd() * 6.283, e = 0.16 * Math.sqrt(rnd());
          const fx = cx + Math.cos(b) * e, fy = cy + Math.sin(b) * e;
          if (depthIn(fx - t.x, fy - t.y) < 0.1) continue;
          c.fillStyle = col; c.globalAlpha = 0.55 + rnd() * 0.45;
          c.beginPath(); c.arc(X(fx), Y(fy), ppu * (0.0035 + rnd() * 0.004), 0, 7); c.fill();
        }
      }
      c.globalAlpha = 1;
      // A dry-stone wall wandering across the pasture.
      const a = rnd() * 6.283, bow = 0.5 + rnd() * 0.1;
      for (let i = 0; i < 34; i++) {
        const u = a + (i / 33 - 0.5) * 2.0;
        const px = Math.cos(u) * bow, py = Math.sin(u) * bow;
        if (depthIn(px, py) < 0.12 || (i > 14 && i < 18)) continue;
        boulder('48,9')(c, X(t.x + px), Y(t.y + py), ppu * (0.013 + rnd() * 0.005), rnd);
      }
    }
    if (t.terrain === 'fields') {
      // Hedges where the plots meet.
      const ang = (t.seed % 628) / 100, ca = Math.cos(ang), sa = Math.sin(ang);
      const cutU = 0.12 + ((t.seed >>> 4) % 10) / 60;
      for (let v = -0.85; v < 0.85; v += 0.036) {
        const px = cutU * ca - v * sa, py = cutU * sa + v * ca;
        if (depthIn(px, py) < 0.1 || Math.hypot(px, py) < CLEAR - 0.02 || rnd() < 0.12) continue;
        shrub(82)(c, X(t.x + px), Y(t.y + py), ppu * (0.016 + rnd() * 0.01), rnd);
      }
    }
    for (const it of itemsFor(t, land.clear ?? CLEAR)) {
      const own = stream((t.seed ^ Math.round(it.x * 9973) ^ Math.round(it.y * 7919) * 31) >>> 0);
      if (seen(it.x, it.y, it.r * 3)) it.draw(c, X(it.x), Y(it.y), it.r * ppu, own);
    }
  }

  // Rocks along the waterline.
  const loc = new Locator(land);
  const rnd = stream(land.seed ^ 0x7a11);
  const draw = boulder('200,7');
  for (let i = 0; i < land.tiles.length * 130; i++) {
    const t = land.tiles[Math.floor(rnd() * land.tiles.length)]!;
    const a = rnd() * 6.283, d = 0.85 + rnd() * 0.36, x = t.x + Math.cos(a) * d, y = t.y + Math.sin(a) * d;
    const r = 0.012 + 0.03 * rnd() * rnd(), s = Math.floor(rnd() * 1e9);
    if (!seen(x, y, r * 3)) continue;
    loc.find(x, y);
    if (loc.tile < 0 || loc.depth > -loc.beach * 0.55 || loc.depth < -loc.beach * 1.05) continue;
    draw(c, X(x), Y(y), r * ppu, stream(s));
  }
}
