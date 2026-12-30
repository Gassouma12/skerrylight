import { drawJob } from './bake.ts';
import type { BakeDone, BakeJob } from './bake.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (ev: MessageEvent<BakeJob>) => {
  const { id } = ev.data;
  try {
    const canvas = new OffscreenCanvas(1, 1);
    drawJob(canvas, ev.data);
    const image = canvas.transferToImageBitmap();
    scope.postMessage({ id, image } satisfies BakeDone, [image]);
  } catch (err) {
    scope.postMessage({ id, error: String(err) } satisfies BakeDone);
  }
};
