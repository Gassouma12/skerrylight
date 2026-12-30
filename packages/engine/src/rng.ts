export interface Rng {
  /** Uniform integer in [0, n). */
  int(n: number): number;
}

/** Deterministic generator (sfc32) for boards, art and simulations. Never used for live dice. */
export function seededRng(seed: string): Rng {
  let h = 1779033703 ^ seed.length;
  const next = () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = next(), b = next(), c = next(), d = next();
  const u32 = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) u32();
  return { int: (n) => Math.floor((u32() / 4294967296) * n) };
}

/** Cryptographic randomness with rejection sampling, so every outcome is exactly equally likely. */
export function secureRng(): Rng {
  const buf = new Uint32Array(1);
  return {
    int(n) {
      const limit = 4294967296 - (4294967296 % n);
      let x: number;
      do {
        crypto.getRandomValues(buf);
        x = buf[0]!;
      } while (x >= limit);
      return x % n;
    },
  };
}

export function secureSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
