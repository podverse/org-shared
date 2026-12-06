/**
 * Seeded randomness. The same seed always produces the same corpus, so ids, GUIDs, and MetaBoost
 * bucket ids stay stable across machines and across regenerations.
 */
export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (list) => list[Math.floor(next() * list.length)];
  const chance = (probability) => next() < probability;
  const chars = (alphabet, length) => {
    let out = '';
    for (let i = 0; i < length; i += 1) {
      out += alphabet[Math.floor(next() * alphabet.length)];
    }
    return out;
  };
  const hex = (length) => chars('0123456789abcdef', length);
  const uuid = () => {
    const variant = '89ab'[Math.floor(next() * 4)];
    return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
  };

  return { next, int, pick, chance, chars, hex, uuid };
}
