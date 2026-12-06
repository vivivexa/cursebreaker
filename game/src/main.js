// main.js — bootstrap and input: reads ?seed= and ?shot=, wires tiles,
// keyboard and buttons to the duel rules, and runs the foe's answering
// turn on a short delay so every cast lands visibly. The deterministic
// screenshot scenes (?shot=cover|cast|rules|win) stage real mid-game
// states through the same state object the game plays with.
import { beginPlayerTurn, castWord, previewCast, runFoeTurn, toggleBurst } from "./duel.js";
import { findWords, shuffleInPlace } from "./rack.js";
import { createGame, currentFoe, trayWord } from "./state.js";
import { renderAll } from "./ui.js";
import {
  sfxBurst, sfxCast, sfxCurse, sfxError, sfxHit, sfxKo, sfxLose, sfxTile, sfxWard,
} from "./audio.js";

const params = new URLSearchParams(window.location.search);
const shotName = params.get("shot");
const seedParam = Number.parseInt(params.get("seed") ?? "", 10);
const baseSeed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

let duelCount = 0;
let state = createGame(baseSeed);
let overlay = "none"; // none | rules | win | lose
let floaterSeq = 0;
let foeTimer = null;

function setMessage(text, kind = "info") {
  state.message = text;
  state.messageKind = kind;
}

function addFloater(text, kind, target) {
  floaterSeq += 1;
  const id = floaterSeq;
  state.floaters.push({ id, text, kind, target, dx: Math.round((state.rng() - 0.5) * 60) });
  window.setTimeout(() => {
    state.floaters = state.floaters.filter((f) => f.id !== id);
    render();
  }, 1400);
}

function render() {
  renderAll(state, handlers);
  document.getElementById("overlay-rules").hidden = overlay !== "rules";
  document.getElementById("overlay-end").hidden = overlay !== "win" && overlay !== "lose";
  if (overlay === "win" || overlay === "lose") fillEndOverlay();
}

function fillEndOverlay() {
  const won = overlay === "win";
  document.getElementById("end-title").textContent = won ? "THE HEXARCH FALLS" : "THE CURSE PREVAILS";
  document.getElementById("end-subtitle").textContent = won
    ? "Three curse-lords broken. The felt is quiet, the brass is yours."
    : `${currentFoe(state).name} keeps the table. Rematch and spend the curses wiser.`;
  document.getElementById("end-stats").innerHTML = `
    <div><span>Words cast</span><strong>${state.stats.casts}</strong></div>
    <div><span>Best word</span><strong>${state.stats.bestWord || "—"}${state.stats.bestDamage ? ` · ${state.stats.bestDamage} dmg` : ""}</strong></div>
    <div><span>Curses faced</span><strong>${state.stats.cursesFaced}</strong></div>
    <div><span>Turns</span><strong>${state.stats.turns}</strong></div>
    <div><span>Your HP left</span><strong>${state.playerHp} / 60</strong></div>`;
  document.getElementById("btn-rematch").textContent = won ? "NEW DUEL" : "REMATCH";
}

function startDuel() {
  duelCount += 1;
  if (foeTimer) window.clearTimeout(foeTimer);
  state = createGame(baseSeed + duelCount * 7919);
  overlay = "none";
  beginPlayerTurn(state, { firstTurn: true });
  setMessage(`${currentFoe(state).name} curses a tile. Build a word — 6+ letters raises your ward.`, "warn");
  render();
}

function onTile(index) {
  if (state.phase !== "player" || overlay !== "none") return;
  if (state.tray.includes(index)) return;
  if (state.rack[index].shattered) return;
  state.tray.push(index);
  sfxTile();
  render();
}

function onTrayTile(pos) {
  if (state.phase !== "player") return;
  state.tray.splice(pos, 1);
  sfxTile();
  render();
}

function typeLetter(letter) {
  if (state.phase !== "player" || overlay !== "none") return;
  const unused = state.rack
    .map((tile, i) => ({ tile, i }))
    .filter(({ tile, i }) => tile.letter === letter && !tile.shattered && !state.tray.includes(i));
  if (unused.length === 0) return;
  const clean = unused.find(({ tile }) => !tile.cursed);
  onTile((clean ?? unused[0]).i);
}

function onShuffle() {
  if (state.phase !== "player") return;
  const order = state.rack.map((_, i) => i);
  shuffleInPlace(state.rng, order);
  const oldRack = state.rack;
  state.rack = order.map((i) => oldRack[i]);
  state.tray = state.tray.map((oldIndex) => order.indexOf(oldIndex));
  sfxTile();
  render();
}

function tilesForWord(word) {
  const used = new Set();
  const indices = [];
  for (const ch of word) {
    const candidates = state.rack
      .map((tile, i) => ({ tile, i }))
      .filter(({ tile, i }) => tile.letter === ch && !tile.shattered && !used.has(i));
    if (candidates.length === 0) return null;
    const clean = candidates.find(({ tile }) => !tile.cursed);
    const chosen = clean ?? candidates[0];
    used.add(chosen.i);
    indices.push(chosen.i);
  }
  return indices;
}

function onHint() {
  if (state.phase !== "player" || state.hintsLeft <= 0) return;
  const letters = state.rack.filter((t) => !t.shattered).map((t) => t.letter);
  let best = null;
  let bestScore = -Infinity;
  for (const word of findWords(letters, 3)) {
    const indices = tilesForWord(word);
    if (!indices) continue;
    const p = previewCast(state, word, indices);
    const score = p.damage - p.selfDamage * 1.5 + (p.ward ? 6 : 0) + word.length;
    if (score > bestScore) {
      bestScore = score;
      best = { word, indices };
    }
  }
  if (!best) return;
  state.hintsLeft -= 1;
  state.tray = best.indices;
  setMessage(`Hint: ${best.word} — check the preview, then CAST.`, "info");
  sfxWard();
  render();
}

const handlers = { onTile, onTrayTile };

function onCast() {
  if (state.phase !== "player" || overlay !== "none") return;
  const word = trayWord(state);
  const result = castWord(state);
  if (!result.ok) {
    setMessage(
      result.reason === "too-short"
        ? "A cast needs at least 3 letters."
        : result.reason === "shattered-tile"
          ? "That tile is shattered — it cannot be spent this turn."
          : `“${word}” is not in the dictionary. The curse waits.`,
      "bad",
    );
    sfxError();
    render();
    return;
  }
  const p = result.preview;
  addFloater(`−${p.damage}`, p.burst ? "burst" : "hit", "foe");
  if (p.selfDamage > 0) addFloater(`−${p.selfDamage} HP`, "curse", "player");
  if (p.burst) sfxBurst();
  else sfxCast();
  sfxHit();
  if (p.ward) sfxWard();
  if (result.outcome === "won") {
    setMessage("THE HEXARCH is broken!", "good");
    overlay = "win";
    sfxKo();
    render();
    return;
  }
  if (result.outcome === "lost") {
    setMessage("The curse burned the last of you.", "bad");
    overlay = "lose";
    sfxLose();
    render();
    return;
  }
  if (result.outcome === "ko") {
    const foe = currentFoe(state);
    setMessage(`KO! ${foe.name} steps to the table. You recover 15 HP.`, "good");
    sfxKo();
    render();
    foeTimer = window.setTimeout(() => {
      beginPlayerTurn(state, { firstTurn: true });
      setMessage(`${foe.name} curses a tile. ${foe.taunt}`, "warn");
      sfxCurse();
      render();
    }, 1500);
    return;
  }
  setMessage(
    p.echoBonus > 0
      ? `Echo +${p.echoBonus}! ${p.ward ? "Ward raised. " : ""}${currentFoe(state).name} answers…`
      : p.ward
        ? `Ward raised. ${currentFoe(state).name} answers…`
        : `${currentFoe(state).name} answers…`,
    "info",
  );
  render();
  foeTimer = window.setTimeout(runFoeAnswer, 950);
}

function runFoeAnswer() {
  const before = state.rack.filter((t) => t.cursed).length;
  const result = runFoeTurn(state);
  if (result.blocked) {
    addFloater("WARD BLOCKS", "ward", "player");
    sfxWard();
  } else if (result.damage > 0) {
    addFloater(`−${result.damage}`, result.charged ? "burst" : "hit", "player");
    sfxHit();
  }
  if (result.shatteredLetter) {
    addFloater(`✕ ${result.shatteredLetter} SHATTERED`, "curse", "player");
  }
  if (result.outcome === "lost") {
    setMessage(`${currentFoe(state).name}'s word was the last straw.`, "bad");
    overlay = "lose";
    sfxLose();
    render();
    return;
  }
  beginPlayerTurn(state);
  const after = state.rack.filter((t) => t.cursed).length;
  sfxCurse();
  const shatterNote = result.shatteredLetter ? ` Your ${result.shatteredLetter} is shattered — dead this turn.` : "";
  if (state.charging) {
    setMessage(`CHARGING — ${currentFoe(state).name}'s next hit deals ${state.charging.amount}. Raise a ward (6+ letters)!${shatterNote}`, "warn");
  } else if (after > before + 1) {
    setMessage(`The ignored curse spread! Spend cursed tiles or the rack burns.${shatterNote}`, "warn");
  } else {
    setMessage(`${currentFoe(state).name} curses another tile. Your cast.${shatterNote}`, "info");
  }
  render();
}

function onBurst() {
  if (state.phase !== "player") return;
  if (toggleBurst(state)) {
    setMessage(state.burstArmed ? "BURST armed — your next cast deals double damage." : "Burst disarmed.", "good");
    sfxBurst();
    render();
  }
}

function bindControls() {
  document.getElementById("btn-cast").addEventListener("click", onCast);
  document.getElementById("btn-shuffle").addEventListener("click", onShuffle);
  document.getElementById("btn-clear").addEventListener("click", () => {
    state.tray = [];
    render();
  });
  document.getElementById("btn-hint").addEventListener("click", onHint);
  document.getElementById("btn-burst").addEventListener("click", onBurst);
  document.getElementById("btn-new-duel").addEventListener("click", startDuel);
  document.getElementById("btn-rematch").addEventListener("click", startDuel);
  document.getElementById("btn-rules").addEventListener("click", () => {
    overlay = "rules";
    render();
  });
  document.getElementById("btn-close-rules").addEventListener("click", () => {
    overlay = "none";
    render();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay === "rules") {
      overlay = "none";
      render();
      return;
    }
    if (overlay !== "none") return;
    if (event.key === "Enter") {
      event.preventDefault();
      onCast();
    } else if (event.key === "Backspace") {
      event.preventDefault();
      state.tray.pop();
      render();
    } else if (/^[a-zA-Z]$/.test(event.key)) {
      typeLetter(event.key.toUpperCase());
    }
  });
}

// ---------- screenshot scenes (?shot= with &seed=N) ----------
function setRack(letters, cursedIndices = [], shatteredIndices = []) {
  state.rack = [...letters].map((letter, i) => ({
    letter,
    cursed: cursedIndices.includes(i),
    shattered: shatteredIndices.includes(i),
  }));
}

function stageCover() {
  // Mid-duel crisis vs MORA: the last cast THUMB echoes into BRIGHT,
  // two curses burning (one spent in the tray, one about to spread
  // from S to E), the A cracked by MORA's SPARKS shatter, burst ready,
  // a charged hit telegraphed. BRIGHT carries one vowel, so MORA's
  // vowel toll bites.
  // Preview math: 12 letter pts +6 curse +4 echo +2 combo = 24;
  // Risk: -3 HP curse, -2 HP vowel toll, curse S spreads if ignored.
  // SPARKS = 12 pts x MORA scale 1.0 = 12 dmg.
  state.foeIndex = 1;
  state.foeHp = 31;
  state.playerHp = 42;
  setRack("BRIGHTAES", [3, 8], [6]); // G and S cursed; A shattered
  state.tray = [0, 1, 2, 3, 4, 5]; // BRIGHT, using the cursed G
  state.echoLetter = "B"; // THUMB ended in B
  state.mana = 10;
  state.burstArmed = false;
  state.comboStreak = 1; // COMBO x2
  state.ward = false;
  state.hintsLeft = 2;
  state.foeTurnCount = 3;
  state.charging = { amount: 18 };
  state.lastFoeWord = "SPARKS";
  state.phase = "player";
  state.stats = { casts: 7, bestWord: "LANTERN", bestDamage: 19, cursesFaced: 5, turns: 8, wordsCast: [] };
  state.log = [
    { who: "player", word: "THUMB", damage: 11, text: "You cast THUMB — 11 dmg" },
    { who: "foe", word: "SPARKS", damage: 12, text: "MORA casts SPARKS — 12 dmg · shatters A" },
  ];
  state.message = "MORA charges! Your A is shattered — echo BRIGHT (+4), pay the vowel toll, or let the S curse spread.";
  state.messageKind = "warn";
  return { overlay: "none" };
}

function stageCast() {
  // The burst lands: CRYSTAL (12 pts +6 curse +2 combo = 20, x2 = 40)
  // breaks MORA down to 15 and raises the ward; MORA's charged hit
  // then breaks on that ward — damage and shatter both blocked, ward
  // spent. CRYSTAL's final L echoes into the LANTERN already forming
  // in the tray (7 +6 curse +4 echo +4 combo = 21 in the preview;
  // LANTERN's two vowels dodge MORA's toll, and 7 letters re-raise
  // the ward).
  state.foeIndex = 1;
  state.foeHp = 15;
  state.playerHp = 39;
  setRack("LANTERNSE", [1]); // A is cursed
  state.tray = [0, 1, 2, 3, 4, 5, 6]; // LANTERN, using the cursed A
  state.echoLetter = "L"; // CRYSTAL ended in L
  state.mana = 0;
  state.burstArmed = false;
  state.comboStreak = 2; // COMBO x3
  state.ward = false; // spent blocking the charged hit and its shatter
  state.hintsLeft = 2;
  state.foeTurnCount = 4;
  state.charging = null; // the charged hit already landed on the ward
  state.lastFoeWord = "QUARTZ";
  state.phase = "player";
  state.stats = { casts: 8, bestWord: "CRYSTAL", bestDamage: 40, cursesFaced: 6, turns: 9, wordsCast: [] };
  state.log = [
    { who: "player", word: "CRYSTAL", damage: 40, text: "You cast CRYSTAL — 40 dmg (BURST)" },
    { who: "foe", word: "", damage: 0, text: "MORA unleashes the charged hit — WARD blocks 18 dmg · ward blocks the shatter" },
  ];
  state.floaters = [{ id: 1, text: "−40", kind: "burst", target: "foe", dx: 0, frozen: true }];
  state.message = "Ward blocked the charged hit and the shatter! LANTERN echoes (+4) — cast to re-raise your ward.";
  state.messageKind = "good";
  return { overlay: "none" };
}

function stageRules() {
  state.foeIndex = 0;
  state.foeHp = 40;
  state.playerHp = 60;
  setRack("CURSEBANK", [0]);
  state.tray = [];
  state.echoLetter = null;
  state.mana = 4;
  state.phase = "player";
  state.message = "";
  return { overlay: "rules" };
}

function stageWin() {
  state.foeIndex = 2;
  state.foeHp = 0;
  state.playerHp = 18;
  setRack("VICTORYES", []);
  state.tray = [];
  state.echoLetter = "Z"; // QUARTZ ended in Z
  state.mana = 6;
  state.comboStreak = 2;
  state.ward = true;
  state.hintsLeft = 1;
  state.phase = "won";
  state.lastFoeWord = "ZIGZAG";
  state.stats = { casts: 23, bestWord: "QUARTZ", bestDamage: 36, cursesFaced: 11, turns: 24, wordsCast: [] };
  state.log = [
    { who: "player", word: "QUARTZ", damage: 36, text: "You cast QUARTZ — 36 dmg (BURST)" },
    { who: "system", word: "", damage: 0, text: "THE HEXARCH is broken!" },
  ];
  state.message = "";
  return { overlay: "win" };
}

function stageShot(name) {
  switch (name) {
    case "cover":
      return stageCover();
    case "cast":
      return stageCast();
    case "rules":
      return stageRules();
    case "win":
      return stageWin();
    default:
      return { overlay: "none" };
  }
}

function fitStage() {
  const stage = document.getElementById("stage");
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  stage.style.transform = `scale(${scale})`;
}

function boot() {
  bindControls();
  fitStage();
  window.addEventListener("resize", fitStage);
  if (shotName) {
    const scene = stageShot(shotName);
    overlay = scene.overlay;
    render();
    let painted = 0;
    const paint = () => {
      render();
      painted += 1;
      if (painted < 2) requestAnimationFrame(paint);
      else window.__shotReady = true;
    };
    requestAnimationFrame(paint);
    return;
  }
  beginPlayerTurn(state, { firstTurn: true });
  setMessage("VEX curses a tile. Build a word — 6+ letters raises your ward.", "warn");
  render();
}

// Exposed for the headless playtest: read-only state access.
window.__cursebreaker = {
  getState: () => state,
  getOverlay: () => overlay,
};

boot();
