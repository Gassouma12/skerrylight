import schema from './maps/map.schema.json' with { type: 'json' };
import { MAP_FILES } from './maps/index.ts';
import type { DeckName } from './config.ts';
import type { Resource, Terrain } from './types.ts';
import { TERRAINS } from './types.ts';

export type Trade = Resource | 'general';
export interface MapDef {
  id: string;
  name: string;
  players: { min: number; max: number };
  deck: DeckName;
  bank: number;
  /** Axial [q, r], pointy-top. */
  tiles: [number, number][];
  terrain: Record<Terrain, number>;
  tokens: number[];
  /** `side` counts clockwise from the upper-right edge. */
  harbours: { q: number; r: number; side: number; trade: Trade }[];
}

type Schema = {
  type?: string; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>;
  additionalProperties?: boolean; items?: Schema; minItems?: number; maxItems?: number;
  minimum?: number; maximum?: number; minLength?: number; pattern?: string;
};

/** Checks a value against the subset of JSON Schema that map.schema.json uses. */
export function schemaErrors(value: unknown, s: Schema, path = 'map'): string[] {
  const out: string[] = [];
  if (s.enum && !s.enum.includes(value)) out.push(`${path} must be one of ${s.enum.join(', ')}`);
  const isType = (t: string) =>
    t === 'integer' ? Number.isInteger(value)
    : t === 'array' ? Array.isArray(value)
    : t === 'object' ? typeof value === 'object' && value !== null && !Array.isArray(value)
    : typeof value === t;
  if (s.type && !isType(s.type)) return [...out, `${path} must be of type ${s.type}`];
  if (typeof value === 'number') {
    if (s.minimum !== undefined && value < s.minimum) out.push(`${path} must be at least ${s.minimum}`);
    if (s.maximum !== undefined && value > s.maximum) out.push(`${path} must be at most ${s.maximum}`);
  }
  if (typeof value === 'string') {
    if (s.minLength !== undefined && value.length < s.minLength) out.push(`${path} is too short`);
    if (s.pattern && !new RegExp(s.pattern).test(value)) out.push(`${path} does not match ${s.pattern}`);
  }
  if (Array.isArray(value)) {
    if (s.minItems !== undefined && value.length < s.minItems) out.push(`${path} has too few items`);
    if (s.maxItems !== undefined && value.length > s.maxItems) out.push(`${path} has too many items`);
    if (s.items) value.forEach((v, i) => out.push(...schemaErrors(v, s.items!, `${path}[${i}]`)));
  } else if (s.type === 'object') {
    const o = value as Record<string, unknown>;
    for (const k of s.required ?? []) if (!(k in o)) out.push(`${path}.${k} is missing`);
    for (const [k, v] of Object.entries(o)) {
      const sub = s.properties?.[k];
      if (sub) out.push(...schemaErrors(v, sub, `${path}.${k}`));
      else if (s.additionalProperties === false) out.push(`${path}.${k} is not allowed`);
    }
  }
  return out;
}

export const SIDES: readonly [number, number][] = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];

/** Structural check plus the facts a schema can't express. */
export function mapErrors(value: unknown): string[] {
  const errs = schemaErrors(value, schema as unknown as Schema);
  if (errs.length) return errs;
  const m = value as MapDef;
  const land = new Set(m.tiles.map(([q, r]) => `${q},${r}`));
  if (land.size !== m.tiles.length) errs.push('two tiles share a position');
  const count = TERRAINS.reduce((n, t) => n + m.terrain[t], 0);
  if (count !== m.tiles.length) errs.push(`terrain adds up to ${count}, but there are ${m.tiles.length} tiles`);
  if (m.tokens.length !== count - m.terrain.desert) errs.push('there must be one token per tile that is not a desert');
  if (m.players.min > m.players.max) errs.push('players.min is above players.max');
  const used = new Set<string>();
  for (const h of m.harbours) {
    const at = `harbour at ${h.q},${h.r} side ${h.side}`;
    const [dq, dr] = SIDES[h.side]!;
    if (!land.has(`${h.q},${h.r}`)) errs.push(`${at} is not on land`);
    else if (land.has(`${h.q + dq},${h.r + dr}`)) errs.push(`${at} is not on the coast`);
    for (const c of [h.side, (h.side + 1) % 6]) {
      const key = cornerKey(h.q, h.r, c);
      if (used.has(key)) errs.push(`${at} shares a corner with another harbour`);
      used.add(key);
    }
  }
  return errs;
}

/** Corners clockwise from the top, in half-widths and half-sizes, so shared corners get equal integers. */
export const CORNERS: readonly [number, number][] = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]];
export const cornerKey = (q: number, r: number, c: number): string =>
  `${2 * q + r + CORNERS[c]![0]},${3 * r + CORNERS[c]![1]}`;

const registry = new Map<string, MapDef>();
export function registerMap(value: unknown): MapDef {
  const errs = mapErrors(value);
  if (errs.length) throw new Error(`Invalid map: ${errs.join('; ')}`);
  const m = value as MapDef;
  registry.set(m.id, m);
  return m;
}
MAP_FILES.forEach(registerMap);

export const allMaps = (): MapDef[] => [...registry.values()];
export function getMap(id: string): MapDef {
  const m = registry.get(id);
  if (!m) throw new Error(`Unknown map: ${id}`);
  return m;
}
export function mapForPlayers(n: number): MapDef {
  const m = allMaps().find((x) => n >= x.players.min && n <= x.players.max);
  if (!m) throw new Error(`No map for ${n} players`);
  return m;
}
