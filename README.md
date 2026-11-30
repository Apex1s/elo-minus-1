# elo -1

**Play it: https://apex1s.github.io/elo-minus-1/**

A chess opening trainer that plays like a roguelike. Pick a side, an opening and an opponent, then try to
get through the first 12 moves with 3 hearts. The opponent never follows a script. It answers the way
real players do, and it keeps steering you back into the positions you got wrong last time.

Everything runs in your browser. No account, no server, your games stay on your device.

## Every opening

Five hand-written repertoires ship with the app (Italian, Najdorf, Queen's Gambit, London, French), and
you can search **every named opening there is**: all 3,865 lines of the Lichess opening catalog, ECO A00
to E99, by name, ECO code or moves. There is also a *Surprise me* button.

A named opening only fixes the first few moves, so after its last move the app keeps going with
**master theory**: your expected move is whatever grandmasters play most in that position (plus any
other move they choose in at least 15% of games), all the way to move 12. Positions with fewer than 12
master games have no theory, and Stockfish judges you instead.

## Opponents

| Mode | What you face |
| --- | --- |
| **Grandmasters** | Replies sampled from over-the-board master games (2200+ FIDE), live from the Lichess masters database. No token needed. |
| **Club players** | Replies sampled from Lichess blitz and rapid games at 1000 to 1400, 1400 to 1800, 1800 to 2200 or 2200+. Needs a free Lichess token (see below). |
| **Stockfish** | The engine itself at 800, 1200, 1600, 2000, 2400, 2800, 3200, or **3800**: Stockfish with no strength limit, thinking 2.5 seconds a move. |

Engine levels are approximate. 1600 to 3200 use Stockfish's own Elo limit. 800 and 1200 use its
skill setting. 3800 is simply full strength.

## How a run works

| Rule | Detail |
| --- | --- |
| Hearts | 3, and they come in halves. Moves are graded like a human annotator would (the Lichess winning-chances scale), so dropping a pawn in an equal game matters more than dropping one when you're already +6. **Inaccuracy:** a tip, no heart lost. **Mistake:** half a heart. **Blunder:** a full heart. **Leaving your book** (or master theory) with a sound move: half a heart; with a bad move, whatever that move deserves. |
| After a mistake | Your move **stays on the board**. The better move shows as an arrow, in the coach's note and on the scoresheet, then the game carries on from where you actually are. |
| End | After your 12th move, or when your hearts run out. |
| Play it out | From the report card you can keep playing the same game, unscored, until mate or a draw. |
| Score | `10 × streak bonus` per good move (bonus goes up by 0.5 every 3 good moves in a row, max ×4), plus `5 × moves reached`, plus `best streak²`. |
| Leaks | Every slip is saved. Opponents lean toward the branches where you slip most. Get one right and it calms down (spaced repetition). |

You can train any opening from either side. Picking **Black + Italian** means you answer with the
Black moves of the Italian lines.

## Run it yourself

```bash
npm install        # also copies the Stockfish WASM engine into public/stockfish
npm run dev        # http://localhost:5199
npm test           # unit tests (vitest)
npm run build      # typecheck + production build in dist/
```

Node 18 or newer. Every push to `main` runs the tests, builds the site and deploys it to GitHub Pages
(`.github/workflows/deploy.yml`).

## Lichess token (club-player mode only)

The Lichess explorer for regular players needs a personal API token. Create one at lichess.org, under
Preferences, then API access tokens. It needs no permissions. Then either paste it in the app (setup
screen, "Add a token", stored only in your browser) or put `VITE_LICHESS_TOKEN=lip_xxx` in `.env.local`.

If any data source is unreachable, a small built-in book
([src/data/fallbackBook.json](src/data/fallbackBook.json)) plus Stockfish takes over, so the app always works.

## Adding openings

**In the app:** Repertoire tab, add an opening (name and side), paste PGN, press *Add lines*. Headers,
comments and nested variations work. Each variation becomes its own line.

**In the code:** edit [src/data/repertoires.json](src/data/repertoires.json):

```json
{
  "id": "caro-kann",
  "name": "Caro-Kann",
  "side": "black",
  "blurb": "1.e4 c6. Solid and annoying.",
  "lines": [
    { "name": "Advance", "pgn": "1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5" }
  ]
}
```

`npm test` checks that every starter line is legal.

## Project layout

```
src/
  lib/          pgn parsing, repertoire index, sampling, scoring, leaks, coach voice,
                Lichess client and offline book, Stockfish worker wrapper and levels
  hooks/useRun  the game loop (opponent, you, judge, feedback)
  screens/      Setup, Game, Leaks, Record (charts, lazy-loaded), Repertoire editor
  components/   Board (react-chessboard + chess.js), nameplates and HUD, scoresheet
  data/         starter repertoires, offline book, opening catalog (built by scripts/build-openings.mjs)
```

Engine: Stockfish 19 lite, single-threaded WASM, in a Web Worker. Opening data: the Lichess opening
explorer. Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)
(CC0). Fonts: Fraunces, Karla and Caveat (bundled).

## License

Code is MIT. Stockfish is GPLv3 and is loaded unmodified from the `stockfish` npm package (source: https://github.com/nmrugg/stockfish.js).
