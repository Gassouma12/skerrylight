/**
 * Bakes the island as one continuous landscape: a heightmap per terrain, then
 * soft hill-shading, faint shadows and ambient occlusion with a single light
 * from the upper left. RELIEF keeps it closer to a painted map than a model. Runs in workers, one rectangular piece of the board at a time.
 */
import type { Terrain } from '@engine';
import { Noise, smooth } from './noise.ts';

export interface BakeTile { x: number; y: number; terrain: Terrain; seed: number }
export interface Land {
  seed: number;
  tiles: BakeTile[];
  /** Radius kept free of scenery in the middle of each tile, for the number token. */
  clear?: number;
}
/** A rectangle in board units, plus pixels per unit. */
export interface Region { x: number; y: number; w: number; h: number; ppu: number }

const APOTHEM = Math.sqrt(3) / 2;
const S3 = Math.sqrt(3);
/** 1 is a full 3D model, 0 a flat drawing. Low, so the pieces stand out from the land. */
const RELIEF = 0.3;
/** How far each terrain is drawn towards its one main colour. */
const CALM = 0.5;
/** Direction towards the light: upper left, fairly low, as at dusk. */
export const LIGHT = { x: -0.56, y: -0.6, z: 0.57 };

type RGB = readonly [number, number, number];
const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const C = {
  mossDark: hex('#1b2f22'), moss: hex('#34502f'), needle: hex('#4b4a2b'),
  grassDeep: hex('#46592a'), grass: hex('#74833a'), grassDry: hex('#a09a52'),
  grainDeep: hex('#93661f'), grain: hex('#c8933a'), grainLight: hex('#efcb78'), soil: hex('#6b4a2c'),
  rockDark: hex('#3d4249'), rock: hex('#7d7f80'), rockWarm: hex('#9c9186'), snow: hex('#eef2f4'), scree: hex('#5b5f4c'),
  veinA: hex('#ffb65c'), veinB: hex('#66c9c1'),
  sandDeep: hex('#94683e'), sand: hex('#c1935c'), sandLight: hex('#e2bd84'),
  shore: hex('#e4cd9a'), shoreWet: hex('#b99f70'), shoreRock: hex('#b5a585'),
  track: hex('#e0c893'), trackDark: hex('#7a6038'),
};
/** The colour each kind of land reads as from across the table. */
const BASE: Record<Terrain, RGB> = { forest: hex('#4f7f3c'), hills: hex('#c9713f'), meadow: hex('#93b84c'), fields: hex('#e3b445'), mountains: hex('#9aa1a8'), desert: hex('#dcc08a') };
const STRATA = ['#6f3220', '#8f4327', '#b45a34', '#cf7a48', '#a04c2c', '#c2683c', '#dc9560'].map(hex);

/** Distance to the hexagon's centre line measured across its flat sides. */
const hexDist = (dx: number, dy: number) =>
  Math.max(Math.abs(dx), Math.abs(dx * 0.5 + dy * APOTHEM), Math.abs(dx * 0.5 - dy * APOTHEM));

/** Finds the tile under a point and how far it is from the edge or the coast. */
export class Locator {
  private grid = new Map<number, number>();
  private n: Noise;
  tiles: BakeTile[];
  constructor(land: Land) {
    this.tiles = land.tiles;
    this.n = new Noise(land.seed ^ 0x51ab);
    land.tiles.forEach((t, i) => {
      const r = Math.round(t.y / 1.5);
      this.grid.set((Math.round(t.x / S3 - r / 2) + 64) * 256 + r + 64, i);
    });
  }
  private tileAt(q: number, r: number): number { return this.grid.get((q + 64) * 256 + r + 64) ?? -1; }
  /** Result of the last call to find(). */
  tile = -1;
  /** Inside: distance to the tile border. Outside: minus the distance to land. */
  depth = 0;
  /** Beach width at this point. */
  beach = 0;
  find(x: number, y: number): void {
    const n = this.n;
    const wx = x + 0.012 * n.at(x * 3.1, y * 3.1) + 0.004 * n.at(x * 13, y * 13);
    const wy = y + 0.012 * n.at(x * 3.1 + 40, y * 3.1) + 0.004 * n.at(x * 13 + 40, y * 13);
    let q = wx / S3 - wy / 3, r = wy / 1.5;
    q = wx / S3 - wy / 3; r = (2 / 3) * wy;
    let rq = Math.round(q), rr = Math.round(r);
    const rs = Math.round(-q - r);
    const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs + q + r);
    if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
    const i = this.tileAt(rq, rr);
    this.beach = 0.17 + 0.1 * n.at(x * 1.25 + 9, y * 1.25) + 0.035 * n.at(x * 5, y * 5 + 5);
    if (i >= 0) {
      const t = this.tiles[i]!;
      this.tile = i;
      this.depth = APOTHEM - hexDist(wx - t.x, wy - t.y);
      return;
    }
    let best = 9, at = -1;
    for (let k = 0; k < 6; k++) {
      const j = this.tileAt(rq + NQ[k]!, rr + NR[k]!);
      if (j < 0) continue;
      const t = this.tiles[j]!;
      const d = hexDist(wx - t.x, wy - t.y) - APOTHEM;
      if (d < best) { best = d; at = j; }
    }
    this.tile = at;
    this.depth = -best;
  }
}
const NQ = [1, 1, 0, -1, -1, 0], NR = [-1, 0, 1, 1, 0, -1];

export interface Baked { rgba: Uint8ClampedArray<ArrayBuffer>; w: number; h: number }

export function bakeTerrain(land: Land, region: Region): Baked {
  const { ppu } = region;
  const pad = Math.ceil(0.16 * ppu);
  const w = Math.round(region.w * ppu), h = Math.round(region.h * ppu);
  const W = w + 2 * pad, H = h + 2 * pad;
  const height = new Float32Array(W * H);
  const color = new Float32Array(W * H * 3);
  const alpha = new Float32Array(W * H);
  /** How polished a pixel is: ore veins and wet sand catch the light. */
  const gloss = new Float32Array(W * H);
  const loc = new Locator(land);
  const N = new Noise(land.seed);
  const M = new Noise(land.seed ^ 0x9e37);

  let cr = 0, cg = 0, cb = 0;
  const set = (c: RGB) => { cr = c[0]; cg = c[1]; cb = c[2]; };
  const mix = (c: RGB, t: number) => {
    if (t <= 0) return;
    const k = t > 1 ? 1 : t;
    cr += (c[0] - cr) * k; cg += (c[1] - cg) * k; cb += (c[2] - cb) * k;
  };

  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = region.x + (i - pad + 0.5) / ppu, y = region.y + (j - pad + 0.5) / ppu;
      const at = j * W + i;
      loc.find(x, y);
      const d = loc.depth;
      if (loc.tile < 0 || -d > loc.beach) { height[at] = -0.05; continue; }
      const tile = loc.tiles[loc.tile]!;
      const lx = x - tile.x, ly = y - tile.y;
      const sx = tile.seed % 97, sy = (tile.seed >>> 8) % 89;
      const px = x + sx, py = y + sy;
      const rise = smooth(0.03, 0.26, d);
      const fine = N.at(px * 22, py * 22);
      let hgt = 0, shine = 0;

      switch (tile.terrain) {
        case 'forest': {
          const n = N.fbm(px * 2.2, py * 2.2, 4);
          hgt = 0.05 + 0.13 * n;
          set(C.mossDark); mix(C.moss, 0.5 + 1.1 * n); mix(C.needle, smooth(0.1, 0.5, M.fbm(px * 5, py * 5, 3)));
          cr += fine * 7; cg += fine * 9; cb += fine * 5;
          break;
        }
        case 'hills': {
          const n = 0.5 + 0.95 * N.fbm(px * 1.25 + 0.12 * M.at(px * 5, py * 5), py * 1.25, 4) + 0.018 * fine;
          const t = Math.max(0, n) * 7;
          const f = Math.floor(t), s = smooth(0.66, 0.98, t - f);
          hgt = ((f + s) / 7) * 0.42;
          set(STRATA[f % 7]!); mix(STRATA[(f + 1) % 7]!, s);
          const riser = s > 0.02 && s < 0.98 ? 1 : 0;
          const band = Math.sin((t - f) * 60);
          if (riser) { cr += band * 10 - 14; cg += band * 7 - 12; cb += band * 5 - 9; }
          else mix(C.grassDeep, smooth(0.12, 0.42, M.fbm(px * 3.2, py * 3.2, 3)) * 0.75);
          const g = fine * 7; cr += g; cg += g * 0.8; cb += g * 0.6;
          break;
        }
        case 'meadow': {
          const n = N.fbm(px * 1.3, py * 1.3, 4);
          hgt = 0.09 + 0.2 * n;
          set(C.grassDeep); mix(C.grass, 0.55 + 1.2 * n); mix(C.grassDry, smooth(0.12, 0.5, M.fbm(px * 2.4, py * 2.4, 3)) * 0.8);
          const blades = M.at(px * 46, py * 17) * 9 + fine * 7;
          cr += blades; cg += blades * 1.15; cb += blades * 0.5;
          hgt += 0.0025 * M.at(px * 40, py * 18);
          break;
        }
        case 'fields': {
          const f = fieldAt(tile, lx, ly);
          const sway = 0.16 * N.at(px * 1.5, py * 1.5) + 0.03 * N.at(px * 5, py * 5);
          const u = lx * f.dx + ly * f.dy + sway;
          const rows = Math.sin(u * 128);
          const along = -lx * f.dy + ly * f.dx;
          const stalk = M.at(u * 74, along * 15);
          const wind = smooth(-0.1, 0.45, N.fbm(px * 1.1 + 7, py * 2.6, 3));
          const ripe = 0.42 + 0.2 * f.tone + 0.3 * wind;
          hgt = 0.07 + 0.0042 * rows + 0.0045 * stalk + 0.03 * N.at(px * 1.2, py * 1.2);
          set(C.grainDeep); mix(C.grain, ripe + 0.42 * (rows * 0.5 + 0.5)); mix(C.grainLight, (wind * 0.55 + 0.25 * stalk) * (rows * 0.5 + 0.6));
          const lane = 1 - smooth(0.012, 0.035, f.gap + 0.008 * fine);
          mix(C.soil, lane); hgt -= lane * 0.03;
          break;
        }
        case 'mountains': {
          const n = N.ridged(px * 0.95 + 0.1 * M.at(px * 2, py * 2), py * 0.95, 6);
          const lift = smooth(0.04, 0.42, d);
          hgt = 0.03 + 0.72 * Math.pow(n, 1.35) * lift;
          set(C.rockDark); mix(C.rock, 0.35 + n * 0.75 + 0.3 * M.fbm(px * 6, py * 6, 3)); mix(C.rockWarm, smooth(0.0, 0.5, M.fbm(px * 2.1, py * 2.1, 3)) * 0.6);
          mix(C.scree, (1 - smooth(0.05, 0.2, hgt)) * 0.75);
          const seam = Math.abs(M.at(px * 1.9, py * 1.9 + 0.35 * N.at(px * 4, py * 4)));
          const vein = (1 - smooth(0.012, 0.04, seam)) * smooth(0.08, 0.2, hgt) * smooth(-0.15, 0.2, N.at(px * 7, py * 7));
          mix((tile.seed & 1) ? C.veinA : C.veinB, vein * 0.85);
          shine = vein;
          mix(C.snow, smooth(0.4, 0.56, hgt + 0.05 * fine + 0.06 * M.at(px * 3, py * 3)) * (1 - vein));
          cr += fine * 6; cg += fine * 6; cb += fine * 6;
          break;
        }
        default: {
          const a = 0.5 + (tile.seed % 7) * 0.12;
          const u = (lx * Math.cos(a) + ly * Math.sin(a)) * 2.3 + 0.55 * N.fbm(px * 1.1, py * 1.1, 3);
          const s = u - Math.floor(u);
          const dune = s < 0.72 ? smooth(0, 0.72, s) : 1 - smooth(0.72, 1, s);
          const v = (lx * Math.cos(a) + ly * Math.sin(a)) * 62 + 5 * N.fbm(px * 2.6, py * 2.6, 3);
          hgt = 0.03 + 0.13 * dune * (0.7 + 0.6 * M.at(px, py)) + 0.0052 * Math.sin(v) * (s < 0.72 ? 1 : 0.2);
          set(C.sandDeep); mix(C.sand, 0.35 + dune * 0.7); mix(C.sandLight, smooth(0.55, 1, dune) * 0.6);
          cr += fine * 5; cg += fine * 4; cb += fine * 3;
        }
      }
      hgt = hgt * rise + 0.03;
      mix(BASE[tile.terrain], CALM);

      // Worn track along the borders, where Roads will be laid.
      if (d > 0) {
        const track = 1 - smooth(0.045, 0.075, d + 0.006 * N.at(px * 9, py * 9));
        if (track > 0) {
          mix(C.track, track); mix(C.trackDark, (1 - smooth(0.006, 0.014, d)) * 0.55);
          hgt += track * (0.006 * M.at(px * 30, py * 30) - 0.004);
        }
      } else {
        // Beach: dry sand, pebbles, then a dark wet rim.
        const out = -d / loc.beach;
        const pebble = smooth(0.18, 0.5, M.at(px * 26, py * 26));
        set(C.shore); mix(C.shoreRock, pebble * 0.65 + 0.35 * smooth(0.1, 0.5, N.at(px * 2.2, py * 2.2))); mix(C.track, 1 - smooth(0, 0.25, out));
        const wet = smooth(0.5, 0.92, out);
        mix(C.shoreWet, wet * 0.8);
        shine = wet * 0.25;
        cr += fine * 8; cg += fine * 7; cb += fine * 6;
        hgt = 0.03 + 0.05 * (1 - out) * out * 4 * 0.3 + pebble * 0.012 - 0.06 * smooth(0.35, 1, out);
      }
      height[at] = hgt;
      color[at * 3] = cr; color[at * 3 + 1] = cg; color[at * 3 + 2] = cb;
      gloss[at] = shine;
      alpha[at] = d >= 0 ? 1 : 1 - smooth(0.82, 1, -d / loc.beach);
    }
  }

  const wide = blur(height, W, H, Math.max(2, Math.round(0.07 * ppu)));
  const near = blur(height, W, H, Math.max(1, Math.round(0.018 * ppu)));
  const rgba = new Uint8ClampedArray(w * h * 4);
  const slope = 0.5 * ppu * 1.15 * RELIEF;
  const steps = 14, stride = 0.024 * ppu;
  const lx = LIGHT.x / Math.hypot(LIGHT.x, LIGHT.y), ly = LIGHT.y / Math.hypot(LIGHT.x, LIGHT.y);
  const drop = (stride / ppu) * 0.62;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const X = i + pad, Y = j + pad, at = Y * W + X, o = (j * w + i) * 4;
      const a = alpha[at]!;
      if (a <= 0) continue;
      const hh = height[at]!;
      const dx = (height[at + 1]! - height[at - 1]!) * slope, dy = (height[at + W]! - height[at - W]!) * slope;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const lit = Math.max(0, (-dx * LIGHT.x - dy * LIGHT.y + LIGHT.z) * inv);
      let sun = 1;
      for (let s = 1; s <= steps; s++) {
        const qx = Math.round(X + lx * stride * s), qy = Math.round(Y + ly * stride * s);
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) break;
        const over = height[qy * W + qx]! - (hh + drop * s);
        if (over > 0) { sun = Math.min(sun, 1 - Math.min(1, over * 26)); if (sun <= 0) break; }
      }
      const cavity = ((hh - wide[at]!) * 3.4 + (hh - near[at]!) * 7) * RELIEF;
      const ao = Math.min(1.16, Math.max(0.5, 1 + cavity));
      const key = (1 - RELIEF) * 0.92 + RELIEF * lit * (0.2 + 0.8 * sun) * 1.75;
      const sky = 0.3 * ao;
      const spec = gloss[at]! * Math.pow(lit, 6) * sun * 120 * RELIEF;
      const r = color[at * 3]! * (key * 1.04 * (0.6 + 0.4 * ao) + sky * 0.86) + spec;
      const g = color[at * 3 + 1]! * (key * 0.99 * (0.6 + 0.4 * ao) + sky * 0.98) + spec * 0.86;
      const b = color[at * 3 + 2]! * (key * 0.93 * (0.6 + 0.4 * ao) + sky * 1.2) + spec * 0.62;
      rgba[o] = curve(r); rgba[o + 1] = curve(g); rgba[o + 2] = curve(b); rgba[o + 3] = a * 255;
    }
  }
  return { rgba, w, h };
}

/** Gentle shoulder, so highlights glow instead of clipping. */
const curve = (v: number) => 255 * (1 - Math.exp(-Math.max(0, v) / 175)) * 1.12;

function blur(src: Float32Array, W: number, H: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    let sum = 0;
    const row = y * W;
    for (let x = -r; x <= r; x++) sum += src[row + Math.min(W - 1, Math.max(0, x))]!;
    for (let x = 0; x < W; x++) {
      tmp[row + x] = sum * k;
      sum += src[row + Math.min(W - 1, x + r + 1)]! - src[row + Math.max(0, x - r)]!;
    }
  }
  for (let x = 0; x < W; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(H - 1, Math.max(0, y)) * W + x]!;
    for (let y = 0; y < H; y++) {
      out[y * W + x] = sum * k;
      sum += tmp[Math.min(H - 1, y + r + 1) * W + x]! - tmp[Math.max(0, y - r) * W + x]!;
    }
  }
  return out;
}

/** Each grain tile is split into two or three plots combed in different directions. */
export function fieldAt(tile: BakeTile, x: number, y: number): { dx: number; dy: number; tone: number; gap: number } {
  const a = (tile.seed % 628) / 100;
  const ca = Math.cos(a), sa = Math.sin(a);
  const u = x * ca + y * sa, v = -x * sa + y * ca;
  const cutU = 0.12 + ((tile.seed >>> 4) % 10) / 60;
  const cutV = -0.1 + ((tile.seed >>> 9) % 10) / 40;
  const side = u > cutU;
  const plot = side ? 0 : v > cutV ? 1 : 2;
  const dir = a + [0.2, 1.75, 0.95][plot]!;
  const gap = side ? u - cutU : Math.min(cutU - u, Math.abs(v - cutV));
  return { dx: Math.cos(dir), dy: Math.sin(dir), tone: [0.9, 0.1, 0.5][plot]!, gap };
}

/** Low-resolution distance from the coast for the water shader: 0.5 at the shoreline, below 0.5 on land. */
export function bakeShore(land: Land, region: Region): Uint8ClampedArray<ArrayBuffer> {
  const w = Math.round(region.w * region.ppu), h = Math.round(region.h * region.ppu);
  const loc = new Locator(land);
  const inside = new Float32Array(w * h), outside = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    loc.find(region.x + (i + 0.5) / region.ppu, region.y + (j + 0.5) / region.ppu);
    const land = loc.tile >= 0 && -loc.depth < loc.beach * 0.92;
    inside[j * w + i] = land ? 1e6 : 0;
    outside[j * w + i] = land ? 0 : 1e6;
  }
  chamfer(inside, w, h); chamfer(outside, w, h);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const d = (outside[i]! - inside[i]!) / region.ppu; // units, + at sea
    out[i * 4] = 128 + d * 84; // reaches 255 about 1.5 units out
    out[i * 4 + 3] = 255;
  }
  return out;
}
function chamfer(d: Float32Array, w: number, h: number): void {
  const D = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let v = d[i]!;
    if (x > 0) v = Math.min(v, d[i - 1]! + 1);
    if (y > 0) { v = Math.min(v, d[i - w]! + 1); if (x > 0) v = Math.min(v, d[i - w - 1]! + D); if (x < w - 1) v = Math.min(v, d[i - w + 1]! + D); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    let v = d[i]!;
    if (x < w - 1) v = Math.min(v, d[i + 1]! + 1);
    if (y < h - 1) { v = Math.min(v, d[i + w]! + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1]! + D); if (x > 0) v = Math.min(v, d[i + w - 1]! + D); }
    d[i] = v;
  }
}
