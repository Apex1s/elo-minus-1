import type { Leak, MoveCount } from './types';

export interface Candidate {
  san: string;
  /** Raw popularity (games played). */
  count: number;
  /** Final sampling weight after leak boosting. */
  weight: number;
  inBook: boolean;
}

export type Rng = () => number;

/** Picks one item proportionally to its weight. Returns null for an empty or all-zero list. */
export function weightedSample<T extends { weight: number }>(items: readonly T[], rng: Rng = Math.random): T | null {
  const total = items.reduce((s, i) => s + Math.max(0, i.weight), 0);
  if (items.length === 0 || total <= 0) return null;
  let r = rng() * total;
  for (const it of items) {
    const w = Math.max(0, it.weight);
    if (w === 0) continue;
    r -= w;
    if (r < 0) return it;
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it && it.weight > 0) return it;
  }
  return null;
}

/**
 * Leak pressure for the subtree reached by `path` (SAN moves from the start):
 * the sum of spaced-repetition weights of leaks whose path starts with it.
 */
export function leakPressure(leaks: readonly Leak[], path: readonly string[]): number {
  let p = 0;
  for (const l of leaks) {
    if (l.path.length < path.length) continue;
    let ok = true;
    for (let i = 0; i < path.length; i++) {
      if (l.path[i] !== path[i]) {
        ok = false;
        break;
      }
    }
    if (ok) p += l.weight;
  }
  return p;
}

/** How strongly leaks bend the opponent towards your weak spots. */
export const LEAK_BOOST = 1.5;
/** Explorer moves below this share are ignored when off-book (avoids 1-game oddities). */
export const MIN_SHARE = 0.02;

/**
 * Builds the opponent's candidate list.
 * - If the repertoire has replies here, only those are candidates (weighted by human popularity).
 * - Otherwise popular human moves are used (off-book: you are judged by the engine).
 * Each candidate is then boosted by the leak pressure of the subtree it leads to.
 */
export function buildCandidates(
  humanMoves: readonly MoveCount[] | null,
  bookReplies: readonly string[],
  leaks: readonly Leak[],
  path: readonly string[],
): Candidate[] {
  const human = humanMoves ?? [];
  const total = human.reduce((s, m) => s + m.count, 0);
  let base: Omit<Candidate, 'weight'>[];

  if (bookReplies.length > 0) {
    const floor = Math.max(1, total * MIN_SHARE);
    base = bookReplies.map((san) => {
      const h = human.find((m) => m.san === san);
      return { san, count: h ? Math.max(h.count, floor) : floor, inBook: true };
    });
  } else {
    base = human
      .filter((m) => total > 0 && m.count / total >= MIN_SHARE)
      .map((m) => ({ san: m.san, count: m.count, inBook: false }));
  }

  const sum = base.reduce((s, c) => s + c.count, 0) || 1;
  return base.map((c) => {
    const share = c.count / sum;
    const pressure = leakPressure(leaks, [...path, c.san]);
    return { ...c, weight: share * (1 + LEAK_BOOST * pressure) };
  });
}
