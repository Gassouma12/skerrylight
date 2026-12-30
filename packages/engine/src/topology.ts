import { CORNERS, SIDES, cornerKey, getMap } from './map.ts';
import type { Trade } from './map.ts';

export interface Tile { id: number; q: number; r: number; x: number; y: number; corners: number[]; edges: number[]; near: number[] }
export interface Corner { id: number; x: number; y: number; tiles: number[]; edges: number[]; near: number[]; trade: Trade | null }
export interface Edge { id: number; a: number; b: number; x: number; y: number; tiles: number[] }
export interface Harbour { edge: number; trade: Trade; /** Unit vector pointing out to sea. */ dx: number; dy: number }
/** Positions use a hexagon size (centre to corner) of 1. */
export interface Topology { tiles: Tile[]; corners: Corner[]; edges: Edge[]; harbours: Harbour[] }

const HALF = Math.sqrt(3) / 2;
const cache = new Map<string, Topology>();

export function topologyOf(mapId: string): Topology {
  const hit = cache.get(mapId);
  if (hit) return hit;
  const map = getMap(mapId);
  const tileAt = new Map(map.tiles.map(([q, r], i) => [`${q},${r}`, i]));
  const cornerAt = new Map<string, number>();
  const edgeAt = new Map<string, number>();
  const corners: Corner[] = [];
  const edges: Edge[] = [];

  const tiles: Tile[] = map.tiles.map(([q, r], id) => {
    const cs = CORNERS.map(([cx, cy], c) => {
      const key = cornerKey(q, r, c);
      let v = cornerAt.get(key);
      if (v === undefined) {
        v = corners.length;
        cornerAt.set(key, v);
        corners.push({ id: v, x: (2 * q + r + cx) * HALF, y: (3 * r + cy) / 2, tiles: [], edges: [], near: [], trade: null });
      }
      corners[v]!.tiles.push(id);
      return v;
    });
    const es = cs.map((a, i) => {
      const b = cs[(i + 1) % 6]!;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      let e = edgeAt.get(key);
      if (e === undefined) {
        e = edges.length;
        edgeAt.set(key, e);
        const A = corners[a]!, B = corners[b]!;
        edges.push({ id: e, a, b, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, tiles: [] });
        A.edges.push(e); B.edges.push(e);
        A.near.push(b); B.near.push(a);
      }
      edges[e]!.tiles.push(id);
      return e;
    });
    const near = SIDES.map(([dq, dr]) => tileAt.get(`${q + dq},${r + dr}`)).filter((t): t is number => t !== undefined);
    return { id, q, r, x: (2 * q + r) * HALF, y: 1.5 * r, corners: cs, edges: es, near };
  });

  const harbours = map.harbours.map((h) => {
    const t = tiles[tileAt.get(`${h.q},${h.r}`)!]!;
    const e = edges[t.edges[h.side]!]!;
    corners[e.a]!.trade = corners[e.b]!.trade = h.trade;
    const len = Math.hypot(e.x - t.x, e.y - t.y);
    return { edge: e.id, trade: h.trade, dx: (e.x - t.x) / len, dy: (e.y - t.y) / len };
  });

  const topo = { tiles, corners, edges, harbours };
  cache.set(mapId, topo);
  return topo;
}
