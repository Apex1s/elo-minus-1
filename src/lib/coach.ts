/** What your coach scribbles in the margin. Plain sentences, a little variety, no jargon dumps. */

function pick(lines: readonly string[]): string {
  return lines[Math.floor(Math.random() * lines.length)] ?? lines[0] ?? '';
}

export const coach = {
  book: () =>
    pick(['Book move. Keep going.', "That's the line.", 'Yes, straight from your prep.', 'Right on cue.', 'Theory. Nicely done.', 'Good, you know this one.']),
  engineTop: () => pick(['Exactly what Stockfish wanted.', 'Spot on. Engine agrees.', 'Lovely, that is the top move.']),
  engineSolid: () => pick(['Solid move.', 'Good, nothing wrong with that.', 'Sensible. Keep it up.']),
  enginePlayable: (pawns: string) => `Playable, about ${pawns} worse than best. Stay sharp.`,
  engineUnknown: () => 'No engine read on that one, so it counts.',
  comboUp: (x: number) => pick([`On a roll. Points now x${x}.`, `Streak bonus up to x${x}.`, `Hot hand. x${x} from here.`]),

  offLine: (yours: string, book: string) => `Not your line. You play ${book} here, not ${yours}.`,
  offLineDetail: (line: string, others: string[]) =>
    `That is "${line}" in your repertoire${others.length ? ` (also fine: ${others.join(', ')})` : ''}. Play on from where you are.`,
  offTheory: (yours: string, main: string) => `Masters play ${main} here, not ${yours}.`,
  offTheoryDetail: (others: string[]) =>
    `That's the main line in master games${others.length ? ` (also seen: ${others.join(', ')})` : ''}. Play on from where you are.`,
  theory: () => pick(['Main line. Grandmasters agree.', 'That is what the masters play.', 'Straight out of master games.']),
  inaccuracy: (best: string) =>
    pick([`Okay, but ${best} was a bit better.`, `Not bad. ${best} was slightly stronger.`, `Playable. ${best} was the cleaner move.`]),
  inaccuracyDetail: () => pick(['No heart lost, just something to remember.', 'Small thing. Keep your hearts.', 'Not a real mistake, keep going.']),
  mistake: (best: string) => pick([`Hmm. ${best} was better.`, `Look at ${best} instead.`, `Slip. ${best} was the move.`]),
  mistakeDetail: (yours: string, pawns: string) => `${yours} gives away about ${pawns} pawns. Half a heart. Play on.`,
  blunder: (best: string) => pick([`Careful. ${best} was the move.`, `Ouch. ${best} was much better.`, `That one hurts. ${best} was needed.`]),
  blunderDetail: (yours: string, pawns: string) => `${yours} gives away about ${pawns} pawns. That's a full heart. Try to hold it together.`,
  mateDetail: (yours: string) => `${yours} allows a mating attack. A full heart. See if you can find a defence.`,
  soundDeviation: () => 'It is a decent move though, so only half a heart.',

  freeGood: () => pick(['Good move.', 'Nice, keep pressing.', 'That works.']),

  verdict(depth: number, mistakes: number, endReason: string): string {
    if (endReason === 'quit') return 'Stopped early. Come back to it.';
    if (endReason === 'gameover') return 'The game ended on the board. Unusual in 12 moves!';
    if (depth >= 12 && mistakes === 0) return 'Twelve for twelve. Frame this one.';
    if (depth >= 12 && mistakes === 1) return 'One slip in twelve. Very close to perfect.';
    if (depth >= 12) return `Made it to move 12 with ${mistakes} slips. Check your leaks.`;
    if (depth <= 4) return 'Out early. The first few moves need another look.';
    return `Out of hearts on move ${depth}. You know more than this, go again.`;
  },
};
