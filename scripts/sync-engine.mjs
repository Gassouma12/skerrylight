// Edge Functions can only bundle files under supabase/functions, so they use a copy of the engine.
// Run `npm run sync` after changing the engine; the tests fail if the copy is stale.
import { cpSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const from = join(import.meta.dirname, '../packages/engine/src');
const to = join(import.meta.dirname, '../supabase/functions/_shared/engine');
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(dir.length + 1)).sort();

if (process.argv.includes('--check')) {
  const a = files(from), b = files(to);
  const stale = a.join() !== b.join() || a.some((f) => readFileSync(join(from, f), 'utf8') !== readFileSync(join(to, f), 'utf8'));
  if (stale) { console.error('supabase/functions/_shared/engine is out of date. Run: npm run sync'); process.exit(1); }
} else {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}
