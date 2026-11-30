export type Side = 'white' | 'black';

export interface RepertoireLine {
  name: string;
  pgn: string;
}

export interface Repertoire {
  id: string;
  name: string;
  side: Side;
  blurb?: string;
  /** ECO code, for openings picked from the catalog. */
  eco?: string;
  /** After the written lines run out, the master-game main line counts as your book. */
  auto?: boolean;
  lines: RepertoireLine[];
}

export interface MoveCount {
  san: string;
  count: number;
}

export interface Leak {
  /** Normalised FEN key (pieces, turn, castling, ep). */
  key: string;
  fen: string;
  /** SAN path from the start position to this position. */
  path: string[];
  openingId: string;
  side: Side;
  myMove: string;
  correctMove: string;
  reason: 'book' | 'engine';
  /** Lifetime number of failures here. */
  fails: number;
  /** Spaced-repetition weight: grows on failure, halves on success. */
  weight: number;
  lastSeen: number;
}

export interface RunRecord {
  id: string;
  date: number;
  openingId: string;
  openingName: string;
  side: Side;
  rating: string;
  score: number;
  depth: number;
  correct: number;
  mistakes: number;
  bestStreak: number;
  /** Average move accuracy (0 to 100). Older records may not have it. */
  accuracy?: number;
  /** Your winning chances when the run ended. */
  finalWin?: number;
}
