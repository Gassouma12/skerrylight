/** Seeded 2D gradient noise, fast enough to bake millions of pixels. */
export class Noise {
  private p: Uint8Array;
  constructor(seed: number) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let s = seed >>> 0 || 1;
    for (let i = 255; i > 0; i--) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const j = (s >>> 8) % (i + 1);
      const t = p[i]!; p[i] = p[j]!; p[j] = t;
    }
    this.p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = p[i & 255]!;
  }
  /** Roughly -1..1. */
  at(x: number, y: number): number {
    const p = this.p;
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const X = xi & 255, Y = yi & 255;
    const a = p[X]! + Y, b = p[X + 1]! + Y;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const n00 = GX[p[a]! & 15]! * fx + GY[p[a]! & 15]! * fy;
    const n10 = GX[p[b]! & 15]! * (fx - 1) + GY[p[b]! & 15]! * fy;
    const n01 = GX[p[a + 1]! & 15]! * fx + GY[p[a + 1]! & 15]! * (fy - 1);
    const n11 = GX[p[b + 1]! & 15]! * (fx - 1) + GY[p[b + 1]! & 15]! * (fy - 1);
    const top = n00 + u * (n10 - n00);
    return 1.45 * (top + v * (n01 + u * (n11 - n01) - top));
  }
  fbm(x: number, y: number, octaves: number): number {
    let sum = 0, amp = 0.5, f = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.at(x * f + i * 17.3, y * f - i * 9.1);
      amp *= 0.5; f *= 2.03;
    }
    return sum;
  }
  /** Sharp crests, 0..1. */
  ridged(x: number, y: number, octaves: number): number {
    let sum = 0, amp = 0.55, f = 1, prev = 1;
    for (let i = 0; i < octaves; i++) {
      let n = 1 - Math.abs(this.at(x * f + i * 31.7, y * f + i * 11.9));
      n *= n;
      sum += n * amp * prev;
      prev = n; amp *= 0.5; f *= 2.1;
    }
    return sum;
  }
}
const GX: number[] = [], GY: number[] = [];
for (let i = 0; i < 16; i++) { GX.push(Math.cos((i + 0.5) * Math.PI / 8)); GY.push(Math.sin((i + 0.5) * Math.PI / 8)); }

export function hash32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Small repeatable random stream for placing scenery. */
export function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const smooth = (a: number, b: number, x: number): number => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};
