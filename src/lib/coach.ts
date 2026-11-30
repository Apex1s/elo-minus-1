/** What your coach scribbles in the margin. Plain sentences, a little variety, no jargon dumps. */

function pick(lines: readonly string[]): string {
  return lines[Math.floor(Math.random() * lines.length)] ?? lines[0] ?? '';
}

export function pct(n: number): string {
  return `${Math.round(n)}%`;
}

export function signedPct(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${r}%` : r < 0 ? `${r}%` : '±0%';
}

export const coach = {
  book: () =>
    pick(['Book move. Keep going.', "That's the line.", 'Yes, straight from your prep.', 'Right on cue.', 'Theory. Nicely done.', 'Good, you know this one.']),
  theory: () => pick(['Main line. Grandmasters agree.', 'That is what the masters play.', 'Straight out of master games.']),
  engineTop: () => pick(['Exactly what Stockfish wanted.', 'Spot on. Engine agrees.', 'Lovely, that is the top move.']),
  engineSolid: () => pick(['Solid move.', 'Good, nothing wrong with that.', 'Sensible. Keep it up.']),
  engineUnknown: () => 'No engine read on that one.',

  offLine: (yours: string, book: string) => `Not your line. You play ${book} here, not ${yours}.`,
  offTheory: (yours: string, main: string) => `Masters play ${main} here, not ${yours}.`,
  inaccuracy: (best: string) =>
    pick([`Okay, but ${best} was a bit better.`, `Not bad. ${best} was slightly stronger.`, `Playable. ${best} was the cleaner move.`]),
  mistake: (best: string) => pick([`Hmm. ${best} was better.`, `Look at ${best} instead.`, `Slip. ${best} was the move.`]),
  blunder: (best: string) => pick([`Careful. ${best} was the move.`, `Ouch. ${best} was much better.`, `That one hurts. ${best} was needed.`]),

  rightMove: (san: string, why: string) => `Right move: ${san} (${why}).`,
  foundIt: (san: string, why: string) => `You found it: ${san} (${why}).`,
  /** "Your winning chances: 54% to 31% (-23%)". */
  chances: (before: number, after: number) => `Your winning chances: ${pct(before)} to ${pct(after)} (${signedPct(after - before)}).`,
  comboUp: (x: number) => pick([`On a roll, points now x${x}.`, `Streak bonus up to x${x}.`, `Hot hand, x${x} from here.`]),

  /** How the opponent's move changed things, from your side. */
  theirMove: (san: string, change: number) =>
    change >= 4 ? `${san} helps you (${signedPct(change)})` : change <= -4 ? `${san} hurts you (${signedPct(change)})` : `${san}, about even`,

  verdict(accuracy: number, finalWin: number, endReason: string): string {
    if (endReason === 'quit') return 'Stopped early. Come back to it.';
    if (endReason === 'gameover') return finalWin > 50 ? 'Game over on the board, and you won it!' : 'Game over on the board. Look at it again.';
    if (accuracy >= 90 && finalWin >= 50) return 'Clean opening. Frame this one.';
    if (accuracy >= 80) return finalWin >= 50 ? 'Solid opening. You come out fine.' : 'Mostly accurate, but the position got away a bit.';
    if (finalWin < 30) return 'Rough one. The leaks page shows where it turned.';
    return 'Some slips in there. Play it again and beat this score.';
  },
};
