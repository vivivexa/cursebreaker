// duel.js — the turn rules: cast preview and resolution, curse spread,
// ward, mana and burst, combo, the echo chain (start a word with your
// last cast's final letter for +4), each curse-lord's toll on certain
// word types, the foe's answering cast with its tile-shattering hit and
// its telegraphed charged hit. The preview and the cast share one math
// function, so what the checklist promises is what lands.
import { isWord, isPalindrome } from "./words.js";
import { GOLD_LETTERS, findWords, letterPoints, refillRack, wordPoints } from "./rack.js";
import { FOES, foeCast, tollFor } from "./foes.js";
import {
  CURSE_DAMAGE_BONUS,
  CURSE_SELF_DAMAGE,
  ECHO_BONUS,
  KO_HEAL,
  MANA_MAX,
  MAX_CURSED,
  PLAYER_MAX_HP,
  burstReady,
  cursedIndices,
  currentFoe,
  pushLog,
  trayWord,
} from "./state.js";

/** Combo level shown in the HUD: x1, x2, x3. */
export function comboLevel(state) {
  return Math.min(3, state.comboStreak + 1);
}

export function comboBonus(state) {
  return (comboLevel(state) - 1) * 2;
}

/**
 * The one math function behind both the preview checklist and the cast.
 * word: the spelled word; tileIndices: rack tiles used, in order.
 */
export function previewCast(state, word, tileIndices) {
  const valid = word.length >= 3 && isWord(word);
  const base = valid ? wordPoints(word) : 0;
  const cursedUsed = tileIndices.filter((i) => state.rack[i]?.cursed).length;
  const curseBonus = valid ? cursedUsed * CURSE_DAMAGE_BONUS : 0;
  const combo = valid ? comboBonus(state) : 0;
  // ECHO chain: a word that starts with the final letter of the
  // player's previous cast echoes for +4. The foe's casts never break
  // the chain; only the player's own last word sets the letter.
  const echoActive = valid && state.echoLetter != null && word[0] === state.echoLetter;
  const echoBonus = echoActive ? ECHO_BONUS : 0;
  const subtotal = base + curseBonus + combo + echoBonus;
  const burst = valid && state.burstArmed;
  const damage = burst ? subtotal * 2 : subtotal;
  // Self-damage has two sources, both shown in the preview's Risk line
  // and both paid on cast: cursed tiles spent, and the foe's toll when
  // the word is of the type that lord taxes.
  const curseSelfDamage = valid ? cursedUsed * CURSE_SELF_DAMAGE : 0;
  const foe = currentFoe(state);
  const toll = valid ? tollFor(foe, word, state.echoLetter) : { triggered: false, cost: 0 };
  const tollCost = toll.cost;
  const selfDamage = curseSelfDamage + tollCost;
  const ward = valid && (word.length >= 6 || isPalindrome(word));
  let manaGain = 0;
  if (valid) {
    for (const ch of word) if (GOLD_LETTERS.has(ch)) manaGain += 2;
    if (word.length >= 6) manaGain += 1;
  }
  const manaAfter = burst ? 0 : Math.min(MANA_MAX, state.mana + manaGain);
  const cursedIgnored = cursedIndices(state).length - cursedUsed;
  const ignoredCurseLetters = cursedIndices(state)
    .filter((i) => !tileIndices.includes(i))
    .map((i) => state.rack[i].letter);
  return {
    valid,
    word,
    base,
    cursedUsed,
    curseBonus,
    comboBonus: combo,
    echoBonus,
    echoActive,
    echoLetter: state.echoLetter ?? null,
    subtotal,
    burst,
    damage,
    curseSelfDamage,
    tollTriggered: toll.triggered,
    tollCost,
    tollName: foe.toll.name,
    tollLabel: foe.toll.label,
    selfDamage,
    ward,
    manaGain,
    manaAfter,
    burstReadyAfter: manaAfter >= MANA_MAX,
    cursedIgnored,
    ignoredCurseLetters,
    spreadsIfIgnored: valid && cursedIgnored > 0 && cursedIndices(state).length < MAX_CURSED,
  };
}

/** Arm or disarm BURST (only meaningful once mana is full). */
export function toggleBurst(state) {
  if (!burstReady(state) && !state.burstArmed) return false;
  state.burstArmed = !state.burstArmed;
  return true;
}

function curseOneTile(state) {
  // A shattered tile is dead and about to be replaced; the curse never
  // lands on it.
  const open = state.rack.map((t, i) => (t.cursed || t.shattered ? -1 : i)).filter((i) => i >= 0);
  if (open.length === 0 || cursedIndices(state).length >= MAX_CURSED) return -1;
  const idx = open[Math.floor(state.rng() * open.length)];
  state.rack[idx].cursed = true;
  state.stats.cursesFaced += 1;
  return idx;
}

/**
 * Start of the player's turn: an ignored curse spreads to a neighbour
 * (cap 3), then the foe curses one more tile.
 */
export function beginPlayerTurn(state, { firstTurn = false } = {}) {
  state.phase = "player";
  state.tray = [];
  // Any cursed tile still standing was ignored by the last cast: it spreads.
  if (!firstTurn && cursedIndices(state).length > 0) {
    spreadCurse(state);
  }
  curseOneTile(state);
  state.lastCastUsedCursed = false;
}

export function spreadCurse(state) {
  const cursed = cursedIndices(state);
  if (cursed.length === 0 || cursed.length >= MAX_CURSED) return -1;
  for (const idx of cursed) {
    for (const n of [idx - 1, idx + 1]) {
      if (n >= 0 && n < state.rack.length && !state.rack[n].cursed && !state.rack[n].shattered) {
        state.rack[n].cursed = true;
        state.stats.cursesFaced += 1;
        return n;
      }
    }
  }
  return curseOneTile(state);
}

/**
 * The strongest 6+ word the rack hides, by letter points (ties break
 * to the shorter word, then to the leftmost tiles). This is the ward
 * word the rack promises; tiles outside it are spares. Returns
 * { word, indices } or null.
 */
function bestRackWord(state) {
  const letters = state.rack.filter((t) => !t.shattered).map((t) => t.letter);
  let best = null;
  for (const word of findWords(letters, 6)) {
    const used = new Set();
    const indices = [];
    let buildable = true;
    for (const ch of word) {
      const candidates = state.rack
        .map((tile, i) => ({ tile, i }))
        .filter(({ tile, i }) => tile.letter === ch && !tile.shattered && !used.has(i));
      if (candidates.length === 0) {
        buildable = false;
        break;
      }
      used.add(candidates[0].i);
      indices.push(candidates[0].i);
    }
    if (!buildable) continue;
    const points = wordPoints(word);
    const indexSum = indices.reduce((sum, i) => sum + i, 0);
    if (
      !best ||
      points > best.points ||
      (points === best.points && word.length < best.word.length) ||
      (points === best.points && word.length === best.word.length && indexSum < best.indexSum)
    ) {
      best = { word, indices, points, indexSum };
    }
  }
  return best;
}

/**
 * Which tile a foe hit shatters: the highest-point spare tile — gold
 * J Q X Z first, then most points, ties to the leftmost. A spare is a
 * tile outside the strongest 6+ word the rack is holding: the shatter
 * wounds your options (a dead gold tile hurts, a lost echo starter
 * stings) without ever breaking the rack's promise that a ward word
 * is hiding in it. The cracked tile is unusable for the player's
 * next turn and is replaced by the refill after that turn's cast.
 */
export function shatterTargetIndex(state) {
  const live = state.rack.map((t, i) => (t.shattered ? -1 : i)).filter((i) => i >= 0);
  if (live.length === 0) return -1;
  const held = bestRackWord(state);
  let spares = live;
  if (held) {
    const inWord = new Set(held.indices);
    spares = live.filter((i) => !inWord.has(i));
    if (spares.length === 0) spares = live;
  }
  spares.sort((a, b) => {
    const ga = GOLD_LETTERS.has(state.rack[a].letter) ? 0 : 1;
    const gb = GOLD_LETTERS.has(state.rack[b].letter) ? 0 : 1;
    if (ga !== gb) return ga - gb;
    const byPoints = letterPoints(state.rack[b].letter) - letterPoints(state.rack[a].letter);
    return byPoints !== 0 ? byPoints : a - b;
  });
  return spares[0];
}

/** Crack the target tile. Returns its index, or -1 when nothing can crack. */
export function applyShatter(state) {
  const idx = shatterTargetIndex(state);
  if (idx < 0) return -1;
  state.rack[idx].shattered = true;
  return idx;
}

/**
 * Resolve the player's cast. Returns a result object describing what
 * happened; phase becomes "foe", "ko", "won" or "lost".
 */
export function castWord(state) {
  const word = trayWord(state);
  const tiles = [...state.tray];
  const preview = previewCast(state, word, tiles);
  if (tiles.some((i) => state.rack[i]?.shattered)) {
    return { ok: false, preview, reason: "shattered-tile" };
  }
  if (!preview.valid) {
    return { ok: false, preview, reason: word.length < 3 ? "too-short" : "not-a-word" };
  }
  const foe = currentFoe(state);
  state.foeHp = Math.max(0, state.foeHp - preview.damage);
  state.playerHp -= preview.selfDamage;
  state.lastCastUsedCursed = preview.cursedUsed > 0;
  state.stats.casts += 1;
  state.stats.turns += 1;
  state.stats.wordsCast.push(word);
  if (preview.damage > state.stats.bestDamage) {
    state.stats.bestDamage = preview.damage;
    state.stats.bestWord = word;
  }
  if (preview.ward) state.ward = true;
  state.mana = preview.manaAfter;
  if (preview.burst) state.burstArmed = false;
  state.comboStreak = word.length >= 5 ? Math.min(2, state.comboStreak + 1) : 0;
  // The cast word's final letter becomes the next ECHO target.
  state.echoLetter = word[word.length - 1];
  state.rack = refillRack(state.rng, state.rack, tiles);
  state.tray = [];
  const tags = [];
  if (preview.burst) tags.push("BURST");
  if (preview.echoBonus > 0) tags.push(`ECHO +${preview.echoBonus}`);
  if (preview.tollCost > 0) tags.push(`${preview.tollLabel} −${preview.tollCost} HP`);
  pushLog(state, {
    who: "player",
    word,
    damage: preview.damage,
    text: `You cast ${word} — ${preview.damage} dmg${tags.length ? ` (${tags.join(" · ")})` : ""}`,
  });
  if (state.foeHp <= 0) {
    return advanceAfterKo(state, preview);
  }
  if (state.playerHp <= 0) {
    state.playerHp = 0;
    state.phase = "lost";
    return { ok: true, preview, outcome: "lost" };
  }
  state.phase = "foe";
  return { ok: true, preview, outcome: "foe-turn" };
}

function advanceAfterKo(state, preview) {
  const foe = currentFoe(state);
  pushLog(state, { who: "system", word: "", damage: 0, text: `${foe.name} is broken!` });
  if (state.foeIndex >= FOES.length - 1) {
    state.phase = "won";
    return { ok: true, preview, outcome: "won" };
  }
  state.foeIndex += 1;
  state.foeHp = currentFoe(state).maxHp;
  state.playerHp = Math.min(PLAYER_MAX_HP, Math.max(1, state.playerHp) + KO_HEAL);
  state.rack = state.rack.map((t) => ({ ...t, cursed: false, shattered: false }));
  state.foeTurnCount = 0;
  state.charging = null;
  state.phase = "ko";
  return { ok: true, preview, outcome: "ko" };
}

/**
 * The foe's answering turn. A telegraphed charged hit lands for its
 * fixed amount; otherwise the foe casts a real word from its own rack.
 * Every third foe cast also telegraphs the next charged hit. A hit
 * that lands also shatters one of the player's tiles; an active ward
 * blocks the damage and the shatter together and is consumed.
 */
export function runFoeTurn(state) {
  const foe = currentFoe(state);
  state.foeTurnCount += 1;
  let word = null;
  let rawDamage = 0;
  let charged = false;
  if (state.charging) {
    rawDamage = state.charging.amount;
    charged = true;
    state.charging = null;
  } else {
    const cast = foeCast(state.rng, foe);
    word = cast.word;
    rawDamage = cast.damage;
    state.lastFoeWord = word;
    if (state.foeTurnCount % 3 === 0) {
      state.charging = { amount: foe.chargedHit };
    }
  }
  const blocked = state.ward && rawDamage > 0;
  const damage = blocked ? 0 : rawDamage;
  if (blocked) state.ward = false;
  state.playerHp = Math.max(0, state.playerHp - damage);
  let shatteredIndex = -1;
  let shatteredLetter = null;
  if (!blocked && rawDamage > 0 && state.playerHp > 0) {
    shatteredIndex = applyShatter(state);
    if (shatteredIndex >= 0) shatteredLetter = state.rack[shatteredIndex].letter;
  }
  const label = charged ? "unleashes the charged hit" : `casts ${word}`;
  pushLog(state, {
    who: "foe",
    word: word ?? "",
    damage,
    text: blocked
      ? `${foe.name} ${label} — WARD blocks ${rawDamage} dmg · ward blocks the shatter`
      : `${foe.name} ${label} — ${damage} dmg${shatteredLetter ? ` · shatters ${shatteredLetter}` : ""}`,
  });
  if (state.playerHp <= 0) {
    state.phase = "lost";
    return { word, damage, rawDamage, blocked, charged, shatteredIndex, shatteredLetter, outcome: "lost" };
  }
  return { word, damage, rawDamage, blocked, charged, shatteredIndex, shatteredLetter, outcome: "player-turn" };
}
