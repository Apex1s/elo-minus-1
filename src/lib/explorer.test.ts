import { describe, expect, it } from 'vitest';
import { getHumanMoves, offlineMoves, RATING_BRACKETS } from './explorer';
import { replay } from './chessUtils';
import fallback from '../data/fallbackBook.json';

describe('offline human book', () => {
  it('has only legal paths and replies', () => {
    for (const [path, replies] of Object.entries(fallback.positions)) {
      const c = replay(path.split(' ').filter(Boolean));
      for (const san of Object.keys(replies)) {
        expect(() => replay([...path.split(' ').filter(Boolean), san]), `${path} -> ${san}`).not.toThrow();
      }
      const found = offlineMoves(c.fen())?.map((m) => m.san) ?? [];
      for (const san of Object.keys(replies)) expect(found).toContain(san);
    }
  });

  it('merges transposing paths', () => {
    const sans = offlineMoves(replay(['d4', 'd5', 'Bf4', 'Nf6']).fen())?.map((m) => m.san) ?? [];
    expect(sans).toEqual(expect.arrayContaining(['e3', 'Nf3', 'Nc3']));
  });

  it('finds positions by transposition', () => {
    const viaTransposition = replay(['Nf3', 'Nc6', 'e4', 'e5']).fen();
    expect(offlineMoves(viaTransposition)?.map((m) => m.san)).toContain('Bc4');
  });

  it('falls back to the offline book without a token', async () => {
    const r = await getHumanMoves(replay(['e4']).fen(), RATING_BRACKETS[1]!);
    expect(r.source).toBe('offline');
    expect(r.moves?.[0]?.san).toBe('e5');
  });

  it('reports no data for unknown positions', async () => {
    const r = await getHumanMoves(replay(['a4', 'h5', 'h4']).fen(), RATING_BRACKETS[0]!);
    expect(r).toEqual({ moves: null, source: 'none' });
  });
});
