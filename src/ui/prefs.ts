/** Small settings kept in the browser. Private windows may refuse storage, which is fine. */
export function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(`skerrylight.${key}`); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
export function save(key: string, value: unknown): void {
  try { localStorage.setItem(`skerrylight.${key}`, JSON.stringify(value)); } catch { /* nothing to remember then */ }
}
export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
