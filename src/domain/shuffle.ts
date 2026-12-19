function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic shuffle: the same seed always gives the same order, so an
 * exercise looks the same when the lesson is resumed. Returns indices into the
 * input. The identity order is avoided whenever another order exists.
 */
export function shuffledIndices(length: number, seed: string): number[] {
  const identity = Array.from({ length }, (_, i) => i);
  if (length < 2) return identity;
  for (let attempt = 0; attempt < 8; attempt++) {
    const random = mulberry32(hash(`${seed}#${attempt}`));
    const order = [...identity];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    if (order.some((v, i) => v !== i)) return order;
  }
  return [...identity.slice(1), 0];
}

export function shuffle<T>(items: readonly T[], seed: string): T[] {
  return shuffledIndices(items.length, seed).map((i) => items[i]!);
}
