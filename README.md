# Gambit Run

A roguelike chess opening trainer. Pick a side, an opening and an opponent rating, then survive
12 moves with 3 lives. The opponent doesn't follow a script: at each position it samples a reply from
real human move frequencies, and it leans toward the positions where you've failed before.

## Run it

```bash
npm install        # also copies the Stockfish WASM engine into public/stockfish
npm run dev        # http://localhost:5199
npm test           # vitest unit tests
npm run build      # typecheck + production build in dist/
```

Node 18+ is required.

## How a run works

| Rule | Detail |
| --- | --- |
| Lives | 3. You lose one if you **leave your repertoire** (book position, different move) or play a move Stockfish rates **≥ 1.0 pawn worse** than the best move (off-book positions). |
| After a mistake | The correct move is shown with an arrow and a one-line reason, then played for you, and the run continues. |
| End | After your 12th move, or when lives reach 0. |
| Score | `10 × combo` per correct move (combo goes up ×0.5 every 3 correct moves in a row, max ×4) + `5 × depth` + `best streak²`. |
| Opponent | In book, it only picks replies from your repertoire, weighted by how often humans play them. Off-book, it picks popular human moves. With no data, it plays a near-best Stockfish move. |
| Leaks | Every miss is stored (FEN, your move, the right move, count). Branches leading to your leaks get more weight. Getting a leak right halves its weight (spaced repetition). |

You can train any opening from either side. For example, picking **Black + Italian** means you answer
with the Black moves of the Italian lines.

## Human move data (Lichess)

The Lichess opening explorer (`explorer.lichess.ovh`) now requires a personal API token. Without one,
the app uses a bundled offline book ([src/data/fallbackBook.json](src/data/fallbackBook.json)) plus
Stockfish, so it always works offline.

To use live data, create a token at lichess.org → Preferences → API access tokens (no scopes needed), then either:

- paste it in the app (Run screen → "use live data"), stored only in your browser, or
- create `.env.local` with `VITE_LICHESS_TOKEN=lip_xxx` and restart `npm run dev`.

Responses are cached in `localStorage` per position and rating bracket. If the request fails (401,
timeout, offline), the app falls back to the offline book.

## Adding openings

**In the app:** Repertoire tab → add an opening (name + side) → paste PGN → *Add lines*. Headers,
comments, NAGs and nested variations are supported. Each variation becomes its own line, and illegal
moves are reported. Edits are saved in `localStorage`; *Reset to starter* restores the shipped set.

**In the code:** edit [src/data/repertoires.json](src/data/repertoires.json):

```json
{
  "id": "caro-kann",
  "name": "Caro-Kann",
  "side": "black",
  "blurb": "1.e4 c6: solid and annoying.",
  "lines": [
    { "name": "Advance", "pgn": "1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5" }
  ]
}
```

`npm test` checks that every starter line is legal. You can also add realistic reply frequencies for
your new branch points to `fallbackBook.json` (keyed by the SAN move path from the start position).

## Project layout

```
src/
  lib/          pure logic: pgn parsing, repertoire index, sampling, scoring, leaks,
                Lichess client + offline book, Stockfish worker wrapper, storage
  hooks/useRun  the run state machine (opponent → you → judge → feedback)
  screens/      Setup, Game, Leaks, Stats (recharts, lazy-loaded), Repertoire editor
  components/   Board (react-chessboard + chess.js, drag & click-to-move), HUD, move list
  data/         starter repertoires and offline human book
```

The engine is Stockfish 19 *lite, single-threaded* WASM (npm `stockfish`), run as a Web Worker at
depth 12. It needs no special COOP/COEP headers.
