// foes.js — the three curse-lords of the ladder: their health, damage
// scale, charged hit, the toll each one levies on certain word types,
// and how each one picks a real word from its own guaranteed rack.
import { dealRack, findWords, wordPoints } from "./rack.js";

export const FOES = [
  {
    id: "vex",
    name: "VEX",
    initial: "V",
    maxHp: 40,
    scale: 0.8,
    chargedHit: 14,
    title: "the Needle",
    taunt: "Small words. Small graves.",
    toll: {
      id: "short",
      name: "Short toll",
      label: "short toll",
      cost: 2,
      rule: "words under 5 letters pay 2 HP",
    },
  },
  {
    id: "mora",
    name: "MORA",
    initial: "M",
    maxHp: 55,
    scale: 1.0,
    chargedHit: 18,
    title: "the Tollkeeper",
    taunt: "Every letter pays its toll.",
    toll: {
      id: "vowel",
      name: "Vowel toll",
      label: "vowel toll",
      cost: 2,
      rule: "words with fewer than 2 vowels pay 2 HP",
    },
  },
  {
    id: "hexarch",
    name: "THE HEXARCH",
    initial: "H",
    maxHp: 75,
    scale: 1.4,
    chargedHit: 34,
    title: "lord of the ninth curse",
    taunt: "Break my curse, little scribe.",
    toll: {
      id: "echo",
      name: "Echo toll",
      label: "echo toll",
      cost: 3,
      rule: "breaking the echo pays 3 HP",
    },
  },
];

export function foeAt(index) {
  return FOES[index];
}

const VOWELS = new Set(["A", "E", "I", "O", "U"]);

/** How many vowels (A E I O U) a word carries. */
export function vowelCount(word) {
  let n = 0;
  for (const ch of word) if (VOWELS.has(ch)) n += 1;
  return n;
}

/**
 * The toll a foe levies on a cast word: each curse-lord taxes a
 * different word type, so the word the rack wants is not always the
 * word the duel wants. VEX taxes short words, MORA words starved of
 * vowels, THE HEXARCH any word that breaks the echo chain (only while
 * an echo is live). Returns { triggered, cost }.
 */
export function tollFor(foe, word, echoLetter) {
  const toll = foe.toll;
  let triggered = false;
  if (toll.id === "short") triggered = word.length < 5;
  else if (toll.id === "vowel") triggered = vowelCount(word) < 2;
  else if (toll.id === "echo") triggered = echoLetter != null && word[0] !== echoLetter;
  return { triggered, cost: triggered ? toll.cost : 0 };
}

/** Damage a foe word deals before any ward: points scaled by tier. */
export function foeWordDamage(foe, word) {
  return Math.round(wordPoints(word) * foe.scale);
}

/**
 * Deal the foe a rack (guaranteed to hide a word) and choose its cast:
 * VEX takes a middling word, MORA a strong one, THE HEXARCH the best
 * its rack offers. Returns { word, damage, rack }.
 */
export function foeCast(rng, foe) {
  const rack = dealRack(rng);
  const letters = rack.map((t) => t.letter);
  const candidates = findWords(letters, 3);
  const scored = candidates
    .map((word) => ({ word, points: wordPoints(word) }))
    .sort((a, b) => b.points - a.points || b.word.length - a.word.length);
  let chosen = scored[0];
  if (foe.id === "vex" && scored.length > 2) {
    // A middling word: around the 60th percentile of its options.
    chosen = scored[Math.floor(scored.length * 0.6)];
  } else if (foe.id === "mora" && scored.length > 1) {
    chosen = scored[Math.min(1, scored.length - 1)];
  }
  return { word: chosen.word, damage: foeWordDamage(foe, chosen.word), rack };
}
