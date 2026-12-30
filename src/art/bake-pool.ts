import { drawJob } from './bake.ts';
import type { BakeDone, BakeJob } from './bake.ts';

/** Spreads baking over a few workers, so the page stays responsive. */
async function inWorkers(jobs: Omit<BakeJob, 'id'>[], onStep: (done: number, total: number) => void): Promise<ImageBitmap[]> {
  const count = Math.min(jobs.length, Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)));
  const out: ImageBitmap[] = new Array(jobs.length);
  let next = 0, done = 0;
  const workers: Worker[] = [];
  try {
    await Promise.all(Array.from({ length: count }, () => new Promise<void>((resolve, reject) => {
      const w = new Worker(new URL('./bake.worker.ts', import.meta.url), { type: 'module' });
      workers.push(w);
      const feed = () => {
        if (next >= jobs.length) return resolve();
        const id = next++;
        w.postMessage({ id, ...jobs[id]! } satisfies BakeJob);
      };
      w.onmessage = (ev: MessageEvent<BakeDone>) => {
        if ('error' in ev.data) return reject(new Error(ev.data.error));
        out[ev.data.id] = ev.data.image;
        onStep(++done, jobs.length);
        feed();
      };
      w.onerror = (e) => reject(new Error(e.message || 'The artwork worker failed to start'));
      feed();
    })));
  } finally {
    workers.forEach((w) => w.terminate());
  }
  return out;
}

/** Some browsers and embedded pages refuse workers or OffscreenCanvas. Then the page paints, a piece at a time. */
async function onPage(jobs: Omit<BakeJob, 'id'>[], onStep: (done: number, total: number) => void): Promise<ImageBitmap[]> {
  const out: ImageBitmap[] = [];
  for (const [id, job] of jobs.entries()) {
    const canvas = document.createElement('canvas');
    drawJob(canvas, { id, ...job });
    out.push(await createImageBitmap(canvas));
    onStep(id + 1, jobs.length);
    await new Promise((r) => setTimeout(r));
  }
  return out;
}
export async function runBakes(jobs: Omit<BakeJob, 'id'>[], onStep: (done: number, total: number) => void): Promise<ImageBitmap[]> {
  try { return await inWorkers(jobs, onStep); } catch { return onPage(jobs, onStep); }
}
