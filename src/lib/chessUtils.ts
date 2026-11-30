import { Chess, type Move } from 'chess.js';

/** Position identity used for transposition-aware lookups: drop the move clocks. */
export function fenKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function uciOf(m: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`;
}

/** Replays SAN moves from the start position. Throws on an illegal move. */
export function replay(sans: readonly string[]): Chess {
  const c = new Chess();
  for (const san of sans) c.move(san);
  return c;
}

function tryMove(fen: string, move: string | { from: string; to: string; promotion?: string }): Move | null {
  try {
    return new Chess(fen).move(move);
  } catch {
    return null;
  }
}

/** Converts a UCI move to SAN in the given position, or null if illegal. */
export function uciToSan(fen: string, uci: string): string | null {
  const promo = uci.slice(4);
  const m = tryMove(fen, promo ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promo } : { from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return m ? m.san : null;
}

export function sanToMove(fen: string, san: string): Move | null {
  return tryMove(fen, san);
}

export function sideToMove(fen: string): 'white' | 'black' {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}
