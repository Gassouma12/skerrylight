import { drawScatter } from './scatter.ts';
import { bakeShore, bakeTerrain } from './terrain.ts';
import type { Land, Region } from './terrain.ts';

export type BakeJob = { id: number; kind: 'ground' | 'shore'; land: Land; region: Region };
export type BakeDone = { id: number; image: ImageBitmap } | { id: number; error: string };

/** Paints one job onto a canvas, in a worker or, where workers are blocked, on the page itself. */
export function drawJob(canvas: OffscreenCanvas | HTMLCanvasElement, { kind, land, region }: BakeJob): void {
  const w = (canvas.width = Math.round(region.w * region.ppu)), h = (canvas.height = Math.round(region.h * region.ppu));
  const c = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  if (kind === 'shore') { c.putImageData(new ImageData(bakeShore(land, region), w, h), 0, 0); return; }
  c.putImageData(new ImageData(bakeTerrain(land, region).rgba, w, h), 0, 0);
  drawScatter(c, land, region);
}
