/**
 * Bundles the game with esbuild instead of Vite, for machines that can't reach
 * the npm registry. `standins` swaps pixi.js and supabase-js for the small test
 * doubles in this folder. Never used for deployment.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
const root = path.resolve(import.meta.dirname, '../..');
const modules = process.env.OFFLINE_MODULES ?? path.join(root, 'node_modules');
const esbuild = createRequire(path.join(modules, 'x.js'))('esbuild');
export async function build(entry, outdir, { define = {}, pixi = true } = {}) {
  const here = (f) => path.join(import.meta.dirname, f);
  const common = {
    bundle: true, format: 'esm', target: 'es2022', jsx: 'automatic', nodePaths: [modules], logLevel: 'warning', sourcemap: 'inline',
    alias: { '@engine': path.join(root, 'packages/engine/src/index.ts'), '@supabase/supabase-js': here('supabase-js.ts'), ...(pixi ? { 'pixi.js': here('pixi.ts') } : {}) },
    define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.VITE_SUPABASE_URL': '""', 'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""', ...define },
    loader: { '.css': 'css' },
  };
  fs.mkdirSync(outdir, { recursive: true });
  await esbuild.build({ ...common, entryPoints: [path.join(root, 'src/art/bake.worker.ts')], outfile: path.join(outdir, 'bake.worker.js') });
  await esbuild.build({
    ...common, entryPoints: [entry], outfile: path.join(outdir, 'main.js'),
    plugins: [{ name: 'worker', setup(b) {
      b.onLoad({ filter: /bake-pool\.ts$/ }, (a) => ({ loader: 'ts', contents: fs.readFileSync(a.path, 'utf8').replaceAll("./bake.worker.ts", './bake.worker.js') }));
    } }],
  });
}
