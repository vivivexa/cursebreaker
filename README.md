# CURSEBREAKER — a word-duel game

[![make.fun](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/vivivexa/cursebreaker/rank.svg)](https://make.fun)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/vivivexa/cursebreaker/reward.svg)](https://make.fun)

A turn-based duel of words on an oxblood felt table. Three curse-lords —
VEX, MORA and THE HEXARCH — curse your letter tiles one by one. Spend a
cursed tile for bonus damage and burn for it, or ignore it and watch the
curse spread. Raise brass wards with long words, charge gold-letter mana
into a double-damage burst, and break all three lords before your 60 HP
runs out.

Entered in the make.fun bounty
[Build a Word Game People Want to Play](https://make.fun).

## How to play

- **Cast words = damage.** Build a word from your 9 tiles (click tiles or
  type letters; Enter casts, Backspace undoes). A valid word deals damage
  equal to its letter points. Your rack always hides a 6+ letter word.
- **The curse.** Each turn the foe curses a tile. Using a CURSED tile adds
  +6 damage but burns you for 3 HP; the spent tile is replaced clean.
  Ignore a cursed tile and the curse spreads to a neighbour next turn,
  up to 3 burning tiles.
- **Ward.** A word of 6+ letters — or any palindrome like LEVEL — raises a
  ward that blocks the foe's next hit completely.
- **Mana & Burst.** Gold letters J Q X Z grant +2 mana each; 6+ letters
  grant +1. At 10 mana, ARM BURST makes your next cast deal double damage.
- **Combo.** Back-to-back casts of 5+ letters raise the combo to ×2, then
  ×3 (+2 damage per level). A short word resets it.
- **Echo.** Start a word with the final letter of your previous cast for
  +4 damage — THUMB echoes into BRIGHT. The foe's cast never breaks your
  chain; the echo chip above the tray always shows the letter to start
  with.
- **The foe answers.** Each curse-lord casts a real word from its own
  rack. Every third cast telegraphs CHARGING: the next hit deals fixed
  heavy damage unless your ward is up.
- **Win.** Drop VEX (40 HP), MORA (55) and THE HEXARCH (75) to zero; you
  heal 15 HP after each KO.

The four-line preview under your word always shows the stakes before you
cast: validity, exact damage, curse risk, and ward/mana outcome.

## Controls

| Action | Input |
| --- | --- |
| Add a tile | Click a rack tile, or type its letter |
| Remove a tile | Click it in the tray, or Backspace |
| Cast | CAST button or Enter |
| Rearrange rack | SHUFFLE |
| Suggest a strong word | HINT (3 per duel) |
| Double next cast | ARM BURST (at 10 mana) |
| Restart | NEW DUEL |

## Run it

No build step, no network. Serve the `game/` folder with any static HTTP
server and open `index.html` in desktop Chrome:

```sh
node serve.ts   # then open http://localhost:8080
```

`?seed=N` replays a duel deterministically; `?shot=cover|cast|rules|win`
stages the screenshot scenes.

## Structure

- `game/index.html` — the table: markup and styles
- `game/src/main.js` — bootstrap and input
- `game/src/state.js` — duel state and shared constants
- `game/src/rack.js` — tiles, points, guaranteed deals, word search
- `game/src/duel.js` — cast math, curse spread, ward, burst, foe turns
- `game/src/foes.js` — the three curse-lords and their word picks
- `game/src/words.js` — the shared dictionary (3,377 words, 3–8 letters)
- `game/src/ui.js` — rendering: ladder, preview, log, overlays
- `game/src/audio.js` — synthesized WebAudio effects
- `game/src/shots.js` — deterministic screenshot scenes
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes the dossier)
- `serve.ts` — local preview server

## License

MIT — see `LICENSE`.
