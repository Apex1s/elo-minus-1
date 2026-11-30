export const MAX_MOVES = 12;
export const START_LIVES = 3;
/** A move losing this many centipawns vs the engine's best costs a life. */
export const BLUNDER_CP = 100;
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

/** Centipawn loss vs the best move (both scores from the mover's point of view). */
export function centipawnLoss(bestCp: number, playedCp: number): number {
  return Math.max(0, bestCp - playedCp);
}

export function isBlunder(bestCp: number, playedCp: number): boolean {
  return centipawnLoss(bestCp, playedCp) >= BLUNDER_CP;
}
