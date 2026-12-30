import { TIDE_KINDS, getMap, topologyOf } from '@engine';
import type { Terrain, TideKind } from '@engine';
import { runBakes } from './bake-pool.ts';
import type { BakeJob } from './bake.ts';
import { tideArt } from './cards.ts';
import { hash32 } from './noise.ts';
import type { Land, Region } from './terrain.ts';

export interface GroundPiece { image: ImageBitmap; x: number; y: number; ppu: number }
export interface BoardArt { ground: GroundPiece[]; shore: ImageBitmap; coast: Region; bounds: Region }

const PIECE = 512;
let cardUrls: Record<TideKind, string> | null = null;
export const tideUrl = (k: TideKind): string => cardUrls?.[k] ?? '';

const toUrl = (cv: HTMLCanvasElement) => new Promise<string>((ok, no) => cv.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : no(new Error('Could not encode card art'))), 'image/jpeg', 0.9));

/** Pictures for cards. Made once per visit. */
async function cards(): Promise<void> {
  if (cardUrls) return;
  const made = {} as Record<TideKind, string>;
  await Promise.all(TIDE_KINDS.map(async (k) => { made[k] = await toUrl(tideArt(k)); }));
  cardUrls = made;
}

/** Pixels per board unit that keep the island sharp on this screen without wasting memory. */
function sharpness(mapId: string): number {
  const topo = topologyOf(mapId);
  const tall = Math.max(...topo.tiles.map((t) => t.y)) - Math.min(...topo.tiles.map((t) => t.y)) + 2.6;
  const fit = (Math.max(innerHeight, innerWidth * 0.6) * Math.min(devicePixelRatio || 1, 2)) / tall;
  const coarse = matchMedia('(pointer: coarse)').matches;
  return Math.round(Math.min(coarse ? 150 : 210, Math.max(110, fit * 1.35)));
}

export async function loadBoardArt(mapId: string, seed: string, terrain: Terrain[], onProgress: (share: number) => void): Promise<BoardArt> {
  const topo = topologyOf(getMap(mapId).id);
  const land: Land = { seed: hash32(seed), tiles: topo.tiles.map((t) => ({ x: t.x, y: t.y, terrain: terrain[t.id]!, seed: hash32(`${seed}:${t.id}`) })) };
  const ppu = sharpness(mapId);
  const xs = topo.tiles.map((t) => t.x), ys = topo.tiles.map((t) => t.y);
  const x0 = Math.min(...xs) - 1.3, y0 = Math.min(...ys) - 1.42;
  const bounds = { x: x0, y: y0, w: Math.max(...xs) + 1.3 - x0, h: Math.max(...ys) + 1.42 - y0, ppu };
  const coast = { x: x0 - 1.6, y: y0 - 1.6, w: bounds.w + 3.2, h: bounds.h + 3.2, ppu: 34 };
  const step = PIECE / ppu, gap = 1 / ppu;
  const jobs: Omit<BakeJob, 'id'>[] = [{ kind: 'shore', land, region: coast }];
  // Pieces overlap by a pixel on every side, so no seams show when zoomed.
  for (let y = 0; y < bounds.h; y += step) for (let x = 0; x < bounds.w; x += step) {
    jobs.push({ kind: 'ground', land, region: { x: x0 + x - gap, y: y0 + y - gap, w: step + 2 * gap, h: step + 2 * gap, ppu } });
  }
  const art = cards();
  const images = await runBakes(jobs, (n, total) => onProgress((n / total) * 0.92));
  await art;
  onProgress(1);
  return { shore: images[0]!, coast, bounds, ground: images.slice(1).map((image, i) => ({ image, x: jobs[i + 1]!.region.x, y: jobs[i + 1]!.region.y, ppu })) };
}
