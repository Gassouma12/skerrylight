/** To add a map: drop its JSON file here and add it to this list. Nothing else changes. */
import type { MapDef } from '../map.ts';
import island from './island.json' with { type: 'json' };
import greatIsland from './great-island.json' with { type: 'json' };

export const MAP_FILES = [island, greatIsland] as unknown as MapDef[];
