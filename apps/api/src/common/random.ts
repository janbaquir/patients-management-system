// Algorithm constants, from the published reference implementations.
const MULBERRY32_INCREMENT = 0x6d2b79f5;
const UINT32_RANGE = 2 ** 32;
const FNV1A_32_OFFSET_BASIS = 0x811c9dc5;
const FNV1A_32_PRIME = 0x01000193;

/** mulberry32: a tiny seeded PRNG, so seeded runs (the seed data, CHAOS_SEED) are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + MULBERRY32_INCREMENT) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_RANGE;
  };
}

/** FNV-1a: turns a text seed such as CHAOS_SEED into a 32-bit number. */
export function hashSeed(text: string): number {
  let hash = FNV1A_32_OFFSET_BASIS;
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, FNV1A_32_PRIME);
  }
  return hash >>> 0;
}
