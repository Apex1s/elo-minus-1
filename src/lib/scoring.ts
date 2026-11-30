export const MAX_MOVES = 12;
export const START_LIVES = 3;
export const POINTS_PER_MOVE = 10;
export const DEPTH_BONUS = 5;

/** Combo multiplier for a streak of consecutive correct moves (including this one). */
export function multiplier(streak: number): number {
  if (streak <= 0) return 1;
  return Math.min(4, 1 + 0.5 * Math.floor(streak / 3));
}

/** Points awarded for one correct move at the given streak. */
export function movePoints(streak: number): number {
  return Math.round(POINTS_PER_MOVE * multiplier(streak));
}

/** Streak bonus added at the end of a run. */
export function streakBonus(bestStreak: number): number {
  return bestStreak * bestStreak;
}

/** End-of-run total: accumulated move points + depth bonus + best-streak bonus. */
export function finalScore(movePointsTotal: number, depth: number, bestStreak: number): number {
  return movePointsTotal + depth * DEPTH_BONUS + streakBonus(bestStreak);
}

/**
 * Winning chances in [-1, 1] for an evaluation in centipawns (the curve Lichess uses).
 * Losing a pawn matters a lot in an equal position and very little when you're already +6.
 */
export function winChance(cp: number): number {
  return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
}

export type Grade = 'good' | 'inaccuracy' | 'mistake' | 'blunder';

/** Grades a move like a human annotator would, from the drop in winning chances (Lichess thresholds). */
export function gradeMove(bestCp: number, playedCp: number): Grade {
  const drop = winChance(bestCp) - winChance(playedCp);
  if (drop >= 0.3) return 'blunder';
  if (drop >= 0.2) return 'mistake';
  if (drop >= 0.1) return 'inaccuracy';
  return 'good';
}

/** Hearts lost: inaccuracies are free, a mistake costs half a heart, a blunder a full one. */
export const HEART_COST: Record<Grade, number> = { good: 0, inaccuracy: 0, mistake: 0.5, blunder: 1 };
/** Leaving your book with a sound move costs half a heart. */
export const BOOK_LEAVE_COST = 0.5;

/** Centipawn loss vs the best move (both scores from the mover's point of view). */
export function centipawnLoss(bestCp: number, playedCp: number): number {
  return Math.max(0, bestCp - playedCp);
}
