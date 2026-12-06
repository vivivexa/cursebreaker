// rack.js — letter tiles: points, the seeded deal that always hides a
// 6+ letter word, refills that repair the guarantee, and word search
// over the shared dictionary.
import { WORDS_BY_LEN, WORDS_6, WORDS_7, WORDS_8 } from "./words.js";

export const RACK_SIZE = 9;

export const LETTER_POINTS = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1,
  M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8,
  Y: 4, Z: 10,
};

export const GOLD_LETTERS = new Set(["J", "Q", "X", "Z"]);

export function letterPoints(letter) {
  return LETTER_POINTS[letter] ?? 0;
}

export function wordPoints(word) {
  let total = 0;
  for (const ch of word) total += letterPoints(ch);
  return total;
}

/** Small deterministic PRNG (mulberry32) so ?seed= replays a duel. */
export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

export function shuffleInPlace(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Decoy letters lean vowel-heavy so racks feel playable; gold letters
// appear now and then to feed the mana economy.
const DECOY_BAG = "AAAAEEEEIIIIOOOUNNRRSTTLLDDGGCCMMPPBBFFHHVVWWYYKJJQXZ";

export function randomLetter(rng) {
  return DECOY_BAG[Math.floor(rng() * DECOY_BAG.length)];
}

function letterCounts(letters) {
  const counts = {};
  for (const ch of letters) counts[ch] = (counts[ch] ?? 0) + 1;
  return counts;
}

function canBuild(word, counts) {
  const need = {};
  for (const ch of word) {
    need[ch] = (need[ch] ?? 0) + 1;
    if (need[ch] > (counts[ch] ?? 0)) return false;
  }
  return true;
}

/** Every dictionary word (3-8 letters) buildable from these letters. */
export function findWords(letters, minLen = 3) {
  const counts = letterCounts(letters);
  const found = [];
  for (let len = 8; len >= minLen; len--) {
    for (const word of WORDS_BY_LEN[len] ?? []) {
      if (canBuild(word, counts)) found.push(word);
    }
  }
  return found;
}

/** The buildable word with the most letter points (ties: longer wins). */
export function bestWord(letters, minLen = 3) {
  let best = null;
  let bestScore = -1;
  for (const word of findWords(letters, minLen)) {
    const score = wordPoints(word) * 10 + word.length;
    if (score > bestScore) {
      bestScore = score;
      best = word;
    }
  }
  return best;
}

/** True when the rack hides at least one word of minLen+ letters. */
export function hasWordOfLength(letters, minLen) {
  return findWords(letters, minLen).length > 0;
}

/**
 * Deal a fresh 9-tile rack that guarantees a 6+ letter word: seed the
 * rack with a 6-8 letter dictionary word, fill the rest with decoys,
 * shuffle. The ward is therefore always reachable.
 */
export function dealRack(rng) {
  const seedPool = [...WORDS_6, ...WORDS_7, ...WORDS_8];
  const seedWord = pick(rng, seedPool);
  const letters = [...seedWord];
  while (letters.length < RACK_SIZE) letters.push(randomLetter(rng));
  shuffleInPlace(rng, letters);
  return letters.map((letter) => ({ letter, cursed: false, shattered: false }));
}

/**
 * Replace the tiles at usedIndices with fresh letters, then repair the
 * 6+ guarantee: if no 6+ word is buildable, swap in the missing letters
 * of a 6-7 letter word that overlaps the rack most. Cursed tiles keep
 * their letters (the curse clings to the tile). A shattered tile is
 * replaced too: it sat dead for the turn just played, and the fresh
 * letter that takes its place goes through the same guarantee repair,
 * so the rack hides a 6+ word again after every refill.
 */
export function refillRack(rng, rack, usedIndices) {
  const used = new Set(usedIndices);
  rack.forEach((tile, i) => {
    if (tile.shattered) used.add(i);
  });
  const next = rack.map((tile, i) =>
    used.has(i) ? { letter: randomLetter(rng), cursed: false, shattered: false } : { ...tile },
  );
  repairGuarantee(rng, next, used);
  return next;
}

function repairGuarantee(rng, rack, freshIndices) {
  const letters = rack.map((t) => t.letter);
  if (hasWordOfLength(letters, 6)) return;
  // Pick the 6-7 letter word needing the fewest swaps.
  let target = null;
  let targetMissing = null;
  for (const word of [...WORDS_6, ...WORDS_7]) {
    const counts = letterCounts(letters);
    const missing = [];
    for (const ch of word) {
      if ((counts[ch] ?? 0) > 0) counts[ch] -= 1;
      else missing.push(ch);
    }
    if (!targetMissing || missing.length < targetMissing.length) {
      target = word;
      targetMissing = missing;
      if (missing.length === 0) break;
    }
  }
  if (!target) return;
  // Surplus slots: tiles whose letter the target does not need. Keep
  // non-fresh tiles first so fresh decoys are swapped away before the
  // player's older letters; cursed tiles are never swapped.
  const need = letterCounts([...target]);
  const order = rack.map((_, i) => i).sort((a, b) => {
    const af = freshIndices.has(a) ? 1 : 0;
    const bf = freshIndices.has(b) ? 1 : 0;
    return af - bf;
  });
  const surplus = [];
  for (const i of order) {
    const letter = rack[i].letter;
    if ((need[letter] ?? 0) > 0) {
      need[letter] -= 1;
    } else if (!rack[i].cursed) {
      surplus.push(i);
    }
  }
  surplus.sort((a, b) => (freshIndices.has(b) ? 1 : 0) - (freshIndices.has(a) ? 1 : 0));
  for (const ch of targetMissing) {
    const slot = surplus.shift();
    if (slot === undefined) break;
    rack[slot] = { letter: ch, cursed: false, shattered: false };
    letters[slot] = ch;
  }
  if (hasWordOfLength(letters, 6)) return;
  // Last resort (cursed tiles blocked every swap): redeal the rack,
  // keeping the curse on the same slots. A fresh deal always hides a
  // 6+ word, so the guarantee holds either way.
  const cursedAt = rack.map((t) => t.cursed);
  const fresh = dealRack(rng);
  fresh.forEach((tile, i) => {
    rack[i] = { letter: tile.letter, cursed: cursedAt[i], shattered: false };
  });
}
