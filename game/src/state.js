// state.js — the duel state: one object every other module reads.
// duel.js mutates it through the turn rules; ui.js only renders it.
import { createRng, dealRack } from "./rack.js";
import { FOES } from "./foes.js";

export const PLAYER_MAX_HP = 60;
export const KO_HEAL = 15;
export const MAX_CURSED = 3;
export const CURSE_DAMAGE_BONUS = 6;
export const CURSE_SELF_DAMAGE = 3;
export const ECHO_BONUS = 4;
export const MANA_MAX = 10;
export const HINTS_PER_DUEL = 3;

export function createGame(seed) {
  const rng = createRng(seed);
  const state = {
    seed,
    rng,
    phase: "player", // player | foe | ko | won | lost
    foeIndex: 0,
    foeHp: FOES[0].maxHp,
    playerHp: PLAYER_MAX_HP,
    rack: dealRack(rng),
    tray: [], // rack indices currently spelling the player's word
    ward: false,
    mana: 0,
    burstArmed: false,
    comboStreak: 0, // consecutive 5+ letter casts already landed
    echoLetter: null, // final letter of the player's last cast; a word starting with it echoes for +4
    hintsLeft: HINTS_PER_DUEL,
    foeTurnCount: 0,
    charging: null, // { amount } telegraphed for the foe's next hit
    lastCastUsedCursed: false,
    lastFoeWord: null,
    log: [],
    floaters: [],
    stats: {
      casts: 0,
      bestWord: "",
      bestDamage: 0,
      cursesFaced: 0,
      turns: 0,
      wordsCast: [],
    },
    message: "",
    messageKind: "info",
  };
  return state;
}

export function currentFoe(state) {
  return FOES[state.foeIndex];
}

export function trayWord(state) {
  return state.tray.map((i) => state.rack[i].letter).join("");
}

export function cursedIndices(state) {
  const out = [];
  state.rack.forEach((tile, i) => {
    if (tile.cursed) out.push(i);
  });
  return out;
}

/** Index of the shattered tile (dead for this turn), or -1. */
export function shatteredIndex(state) {
  return state.rack.findIndex((tile) => tile.shattered);
}

/** Letters the player can actually spend this turn (shattered excluded). */
export function activeLetters(state) {
  return state.rack.filter((tile) => !tile.shattered).map((tile) => tile.letter);
}

export function burstReady(state) {
  return state.mana >= MANA_MAX;
}

export function pushLog(state, entry) {
  state.log.push(entry);
  if (state.log.length > 6) state.log.shift();
}
