// ui.js — renders the duel table from state: ladder, foe medal and HP,
// the rack and tray tiles, the echo chip and curse-spread tendril, the
// four-line cast preview, ward/mana/combo
// badges, the duel log and the rules/win/lose overlays. It never
// changes game rules; it only paints what duel.js decided.
import { FOES } from "./foes.js";
import { GOLD_LETTERS, letterPoints } from "./rack.js";
import { comboLevel, previewCast } from "./duel.js";
import { ECHO_BONUS, MANA_MAX, burstReady, currentFoe, trayWord } from "./state.js";

function el(id) {
  return document.getElementById(id);
}

function tileButtonClass(tile, spent = false) {
  return [
    "tile-btn",
    GOLD_LETTERS.has(tile.letter) ? "gold" : "",
    tile.cursed ? "cursed" : "",
    tile.shattered ? "shattered" : "",
    spent ? "spent" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function tileHtml(tile) {
  const curseTag = tile.cursed ? `<span class="curse-tag">CURSED</span>` : "";
  const flame = tile.cursed ? `<span class="flame" aria-hidden="true">▲</span>` : "";
  const seal = tile.cursed ? `<span class="wax-seal" aria-hidden="true"></span>` : "";
  const shatterTag = tile.shattered ? `<span class="shatter-tag">SHATTERED</span>` : "";
  const crack = tile.shattered
    ? `<svg class="crack" viewBox="0 0 66 78" aria-hidden="true"><path d="M10 4 L26 26 L18 40 L34 58 L28 74 M26 26 L44 20 L56 34 M18 40 L4 50 M34 58 L52 66" fill="none" stroke="#4a4038" stroke-width="2.4" stroke-linecap="round"/></svg>`
    : "";
  return `<span class="tile-letter">${tile.letter}</span><span class="tile-points">${letterPoints(tile.letter)}</span>${flame}${seal}${curseTag}${crack}${shatterTag}`;
}

function renderLadder(state) {
  const ladder = el("ladder");
  ladder.innerHTML = FOES.map((foe, i) => {
    const status = i < state.foeIndex || state.phase === "won" ? "down" : i === state.foeIndex ? "active" : "waiting";
    const hp = i === state.foeIndex ? state.foeHp : i < state.foeIndex || state.phase === "won" ? 0 : foe.maxHp;
    return `<div class="ladder-chip ${status}"><span class="ladder-initial">${foe.initial}</span><span class="ladder-name">${foe.name}</span><span class="ladder-hp">${hp}/${foe.maxHp} HP</span></div>`;
  }).join("");
}

function renderFoe(state) {
  const foe = currentFoe(state);
  el("foe-medal-initial").textContent = foe.initial;
  el("foe-name").textContent = foe.name;
  el("foe-title").textContent = foe.title;
  el("foe-taunt").textContent = `“${foe.taunt}”`;
  const pct = Math.max(0, Math.round((state.foeHp / foe.maxHp) * 100));
  el("foe-hp-fill").style.width = pct + "%";
  el("foe-hp-text").textContent = `${state.foeHp} / ${foe.maxHp} HP`;
  el("foe-toll").textContent = `${foe.toll.name}: ${foe.toll.rule}`;
  const banner = el("charging-banner");
  if (state.charging) {
    banner.hidden = false;
    banner.textContent = `CHARGING — next hit ${state.charging.amount}`;
  } else {
    banner.hidden = true;
  }
  const wordBox = el("foe-word");
  if (state.lastFoeWord) {
    wordBox.innerHTML =
      `<span class="foe-word-label">${foe.name} cast</span>` +
      [...state.lastFoeWord]
        .map((ch) => `<span class="mini-tile${GOLD_LETTERS.has(ch) ? " gold" : ""}">${ch}</span>`)
        .join("");
  } else {
    wordBox.innerHTML = `<span class="foe-word-label">${foe.name} is watching your rack…</span>`;
  }
}

function renderLog(state) {
  const log = el("log");
  const lines = state.log.slice(-2);
  log.innerHTML = lines
    .map((entry) => `<div class="log-line ${entry.who}">${entry.text}</div>`)
    .join("");
}

function renderRackAndTray(state, handlers) {
  const rack = el("rack");
  rack.innerHTML = "";
  state.rack.forEach((tile, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = tileButtonClass(tile, state.tray.includes(i));
    btn.dataset.index = String(i);
    btn.disabled = state.tray.includes(i) || state.phase !== "player" || tile.shattered;
    btn.innerHTML = tileHtml(tile);
    btn.setAttribute(
      "aria-label",
      `Tile ${tile.letter}, ${letterPoints(tile.letter)} points${tile.cursed ? ", cursed" : ""}${tile.shattered ? ", shattered, unusable this turn" : ""}${GOLD_LETTERS.has(tile.letter) ? ", gold" : ""}`,
    );
    btn.addEventListener("click", () => handlers.onTile(i));
    rack.appendChild(btn);
  });
  const tray = el("tray");
  tray.innerHTML = "";
  if (state.tray.length === 0) {
    tray.innerHTML = `<span class="tray-empty">Build a word — click tiles or type letters</span>`;
  }
  state.tray.forEach((tileIndex, pos) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const echoStart = pos === 0 && state.echoLetter != null && state.rack[tileIndex].letter === state.echoLetter;
    btn.className = tileButtonClass(state.rack[tileIndex]) + " tray-tile" + (echoStart ? " echo-start" : "");
    btn.innerHTML = tileHtml(state.rack[tileIndex]);
    btn.setAttribute("aria-label", `Remove ${state.rack[tileIndex].letter} from the word`);
    btn.addEventListener("click", () => handlers.onTrayTile(pos));
    tray.appendChild(btn);
  });
}

// The curse-spread telegraph: an ember tendril arcs from a cursed tile
// the player is ignoring to the clean neighbour it will ignite next
// turn (the same neighbour spreadCurse picks). Tiles already in the
// tray are being spent, so they never show a tendril.
function renderSpreadArrow(state) {
  const rack = el("rack");
  let source = -1;
  let target = -1;
  for (let i = 0; i < state.rack.length && source < 0; i++) {
    if (!state.rack[i].cursed || state.tray.includes(i)) continue;
    for (const n of [i - 1, i + 1]) {
      if (n >= 0 && n < state.rack.length && !state.rack[n].cursed && !state.rack[n].shattered) {
        source = i;
        target = n;
        break;
      }
    }
  }
  if (source < 0) return;
  const step = 70; // 66px tile + 4px gap
  const x1 = source * step + 33;
  const x2 = target * step + 33;
  const mid = (x1 + x2) / 2;
  const overlay = document.createElement("div");
  overlay.className = "spread-overlay";
  overlay.setAttribute("aria-hidden", "true");
  overlay.innerHTML =
    `<svg width="626" height="40" viewBox="0 0 626 40">` +
    `<defs><marker id="spread-head" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">` +
    `<path d="M0,0 L7,3 L0,6 Z" fill="#ff7a3c"/></marker></defs>` +
    `<path d="M${x1},38 Q${mid},2 ${x2},34" fill="none" stroke="#ff7a3c" stroke-width="3.5" ` +
    `stroke-linecap="round" stroke-dasharray="1 6" marker-end="url(#spread-head)"/>` +
    `<circle cx="${x1}" cy="38" r="4" fill="#ff5a2a"/></svg>` +
    `<span class="spread-label" style="left:${mid}px">spreads</span>`;
  rack.appendChild(overlay);
}

function renderEchoChip(state) {
  const chip = el("echo-chip");
  const word = trayWord(state);
  if (state.echoLetter == null) {
    chip.className = "echo-chip idle";
    chip.textContent = `ECHO: start your next word with this cast's final letter (+${ECHO_BONUS})`;
    return;
  }
  const active = word.length > 0 && word[0] === state.echoLetter;
  chip.className = active ? "echo-chip active" : "echo-chip";
  chip.textContent = active
    ? `ECHO: start with ${state.echoLetter} (+${ECHO_BONUS}) — ACTIVE`
    : `ECHO: start with ${state.echoLetter} (+${ECHO_BONUS})`;
}

function renderPreview(state) {
  const word = trayWord(state);
  const p = previewCast(state, word, state.tray);
  const box = el("preview");
  const foe = currentFoe(state);
  let risk;
  if (!p.valid) {
    risk = word.length === 0 ? "Pick tiles to see the stakes" : "No cast yet — the curse waits";
  } else {
    const parts = [];
    if (p.curseSelfDamage > 0) parts.push(`−${p.curseSelfDamage} HP curse`);
    if (p.tollCost > 0) parts.push(`−${p.tollCost} HP ${p.tollLabel}`);
    if (p.spreadsIfIgnored) {
      parts.push(
        p.ignoredCurseLetters.length === 1
          ? `curse ${p.ignoredCurseLetters[0]} spreads if ignored`
          : "curses spread if ignored",
      );
    }
    risk = parts.length > 0 ? `Risk: ${parts.join(" · ")}` : "Risk: none";
  }
  const wardLine = p.valid
    ? p.ward
      ? `Ward: READY (${word.length >= 6 ? "6+ letters" : "palindrome"}) — blocks next hit · Mana ${p.manaAfter}/${MANA_MAX}${p.burstReadyAfter ? " BURST READY" : ""}`
      : `Ward: not raised (needs 6+ letters or a palindrome) · Mana ${p.manaAfter}/${MANA_MAX}${p.burstReadyAfter ? " BURST READY" : ""}`
    : `Ward: 6+ letters or a palindrome raises it · Mana ${state.mana}/${MANA_MAX}`;
  const damageLine = p.valid
    ? `Damage ${p.damage} to ${foe.name} (${p.base} letter pts${p.curseBonus ? ` +${p.curseBonus} curse` : ""}${p.echoBonus ? ` +${p.echoBonus} echo` : ""}${p.comboBonus ? ` +${p.comboBonus} combo` : ""}${p.burst ? " ×2 BURST" : ""})`
    : "Damage —";
  box.innerHTML = `
    <div class="preview-row ${word.length ? (p.valid ? "ok" : "bad") : ""}"><span class="preview-mark">${word.length ? (p.valid ? "✓" : "✗") : "·"}</span><span>${word.length ? (p.valid ? `Valid word: ${word}` : `Not in the dictionary: ${word}`) : "Valid word — build one from the rack"}</span></div>
    <div class="preview-row"><span class="preview-mark">⚔</span><span>${damageLine}</span></div>
    <div class="preview-row ${p.valid && (p.selfDamage > 0 || p.spreadsIfIgnored) ? "warn" : ""}"><span class="preview-mark">▲</span><span>${risk}</span></div>
    <div class="preview-row ${p.valid && p.ward ? "ok" : ""}"><span class="preview-mark">⛉</span><span>${wardLine}</span></div>`;
  return p;
}

function renderPlayer(state) {
  const pct = Math.max(0, Math.round((state.playerHp / 60) * 100));
  el("player-hp-fill").style.width = pct + "%";
  el("player-hp-text").textContent = `${state.playerHp} / 60 HP`;
  const ward = el("ward-badge");
  ward.className = state.ward ? "badge ward on" : "badge ward";
  ward.textContent = state.ward ? "⛉ WARD ACTIVE — next hit blocked" : "⛉ Ward down — cast 6+ letters";
  const manaPct = Math.round((state.mana / MANA_MAX) * 100);
  el("mana-fill").style.width = manaPct + "%";
  el("mana-text").textContent = `Mana ${state.mana}/${MANA_MAX}`;
  const burst = el("burst-state");
  if (state.burstArmed) {
    burst.className = "badge burst armed";
    burst.textContent = "BURST ARMED — next cast ×2";
  } else if (burstReady(state)) {
    burst.className = "badge burst ready";
    burst.textContent = "BURST READY — press BURST to arm ×2";
  } else {
    burst.className = "badge burst";
    burst.textContent = "Burst: gold J Q X Z = +2 mana · 6+ letters = +1";
  }
  el("combo-state").textContent = `COMBO ×${comboLevel(state)}${comboLevel(state) > 1 ? ` (+${(comboLevel(state) - 1) * 2} dmg)` : " — cast 5+ letters to build it"}`;
  el("hints-state").textContent = `Hints left: ${state.hintsLeft}`;
}

function renderButtons(state) {
  const playing = state.phase === "player";
  el("btn-cast").disabled = !playing || state.tray.length < 3;
  el("btn-shuffle").disabled = !playing;
  el("btn-clear").disabled = !playing || state.tray.length === 0;
  el("btn-hint").disabled = !playing || state.hintsLeft <= 0;
  el("btn-hint").textContent = `HINT (${state.hintsLeft})`;
  const burstBtn = el("btn-burst");
  burstBtn.disabled = !playing || (!burstReady(state) && !state.burstArmed);
  burstBtn.className = state.burstArmed ? "btn burst-btn armed" : burstReady(state) ? "btn burst-btn ready" : "btn burst-btn";
  burstBtn.textContent = state.burstArmed ? "BURST ARMED ×2" : "ARM BURST";
}

function renderFloaters(state) {
  const layer = el("floaters");
  layer.innerHTML = state.floaters
    .map((f) => `<div class="floater ${f.kind} ${f.target}${f.frozen ? " frozen" : ""}" style="--dx:${f.dx ?? 0}px">${f.text}</div>`)
    .join("");
}

function renderMessage(state) {
  const msg = el("message");
  msg.textContent = state.message;
  msg.className = `message ${state.messageKind}`;
}

export function renderAll(state, handlers) {
  renderLadder(state);
  renderFoe(state);
  renderLog(state);
  renderRackAndTray(state, handlers);
  renderSpreadArrow(state);
  renderEchoChip(state);
  renderPreview(state);
  renderPlayer(state);
  renderButtons(state);
  renderFloaters(state);
  renderMessage(state);
  el("foe-medal").classList.toggle("shaken", state.floaters.some((f) => f.target === "foe"));
}
