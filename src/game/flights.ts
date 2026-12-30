import type { Resource } from '@engine';
import { RESOURCE_GLYPH, RESOURCE_TINT } from '../art/glyphs.ts';
import { landUrl } from '../art/assets.ts';

export function spotOf(selector: string): { x: number; y: number } | null {
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return null;
}
/** Sends small cards across the screen. Resolves when the last one lands. */
export async function fly(res: Resource, n: number, from: { x: number; y: number }, to: { x: number; y: number }, delay: number, ms: number): Promise<void> {
  const g = RESOURCE_GLYPH[res];
  await Promise.all(Array.from({ length: Math.min(n, 5) }, async (_, i) => {
    const el = document.createElement('div');
    el.className = 'flight';
    el.style.backgroundImage = `url("${landUrl(res)}")`;
    el.style.setProperty('--tint', RESOURCE_TINT[res]);
    el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${g.d}"/></svg>`;
    document.body.append(el);
    const bow = Math.min(90, Math.hypot(to.x - from.x, to.y - from.y) * 0.22), sx = from.x + i * 7, mx = (sx + to.x) / 2, my = (from.y + to.y) / 2 - bow;
    const at = (x: number, y: number, s: number, r: number) => `translate(${x}px,${y}px) translate(-50%,-50%) scale(${s}) rotate(${r}deg)`;
    const run = el.animate([
      { transform: at(sx, from.y, 0.3, -20), opacity: 0 },
      { transform: at(sx, from.y - 16, 1.05, -6), opacity: 1, offset: 0.2 },
      { transform: at(mx, my, 1, 8), opacity: 1, offset: 0.6 },
      { transform: at(to.x, to.y, 0.55, 0), opacity: 0.9 },
    ], { duration: ms, delay: delay + i * 45, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' });
    // A hidden tab never finishes animations, so don't wait on the clock alone.
    await Promise.race([run.finished.catch(() => {}), new Promise((r) => setTimeout(r, ms + delay + 600))]);
    el.remove();
  }));
}
