import { useEffect, useRef } from 'react';
import { runBakes } from '../art/bake-pool.ts';
import { hash32 } from '../art/noise.ts';
import type { Terrain } from '@engine';

const ISLE: [number, number, Terrain][] = [[-2, 0, 'forest'], [-1, 0, 'mountains'], [0, 0, 'meadow'], [1, 0, 'fields'], [2, 0, 'hills'], [-1, -1, 'forest'], [0, -1, 'hills'], [1, -1, 'forest'], [2, -1, 'mountains'], [-2, 1, 'fields'], [-1, 1, 'meadow'], [0, 1, 'forest'], [1, 1, 'mountains'], [-3, 1, 'mountains']];
let cached: ImageBitmap | null = null;

/** A stretch of coast behind the menus, drawn by the same painter as the board. */
export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    const paint = (img: ImageBitmap) => { const c = ref.current; if (!live || !c) return; c.width = img.width; c.height = img.height; c.getContext('2d')!.drawImage(img, 0, 0); c.classList.add('in'); };
    if (cached) { paint(cached); return; }
    const tiles = ISLE.map(([q, r, terrain], i) => ({ x: Math.sqrt(3) * (q + r / 2), y: 1.5 * r, terrain, seed: hash32(`coast${i}`) }));
    runBakes([{ kind: 'ground', land: { seed: 77, clear: 0, tiles }, region: { x: -6, y: -3.1, w: 12, h: 6, ppu: 130 } }], () => {}).then(([img]) => { cached = img!; paint(img!); }, () => { /* the page works without it */ });
    return () => { live = false; };
  }, []);
  return <div className="backdrop" aria-hidden="true"><canvas ref={ref} /></div>;
}
