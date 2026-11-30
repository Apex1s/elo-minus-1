import { fenKey } from './chessUtils';
import type { Leak, Side } from './types';
import { loadJSON, saveJSON } from './storage';

const KEY = 'gr.leaks.v1';

export function loadLeaks(): Leak[] {
  const v = loadJSON<Leak[]>(KEY, []);
  return Array.isArray(v) ? v : [];
}

export function saveLeaks(leaks: Leak[]): void {
  saveJSON(KEY, leaks);
}

export interface FailInput {
  fen: string;
  path: string[];
  openingId: string;
  side: Side;
  myMove: string;
  correctMove: string;
  reason: 'book' | 'engine';
}

/** Records a failure: bumps lifetime fails and the spaced-repetition weight. Pure. */
export function recordFail(leaks: readonly Leak[], f: FailInput, now = Date.now()): Leak[] {
  const key = fenKey(f.fen);
  const existing = leaks.find((l) => l.key === key && l.openingId === f.openingId && l.side === f.side);
  if (existing) {
    return leaks.map((l) =>
      l === existing
        ? { ...l, fails: l.fails + 1, weight: l.weight + 1, myMove: f.myMove, correctMove: f.correctMove, reason: f.reason, lastSeen: now }
        : l,
    );
  }
  return [
    ...leaks,
    { key, fen: f.fen, path: f.path, openingId: f.openingId, side: f.side, myMove: f.myMove, correctMove: f.correctMove, reason: f.reason, fails: 1, weight: 1, lastSeen: now },
  ];
}

/** Records a success at a known leak: halves its weight (lifetime fails are kept). Pure. */
export function recordSuccess(leaks: readonly Leak[], fen: string, openingId: string, side: Side): Leak[] {
  const key = fenKey(fen);
  return leaks.map((l) =>
    l.key === key && l.openingId === openingId && l.side === side ? { ...l, weight: l.weight < 0.15 ? 0 : l.weight / 2 } : l,
  );
}
