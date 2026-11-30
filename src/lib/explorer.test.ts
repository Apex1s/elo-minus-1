import { afterEach, describe, expect, it, vi } from 'vitest';
import { getHumanMoves, offlineMoves, parseExplorer, poolLabel, RATING_BRACKETS } from './explorer';
import { replay } from './chessUtils';
import fallback from '../data/fallbackBook.json';

const bracket = RATING_BRACKETS[1]!;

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

  it('falls back to the offline book for Lichess players without a token', async () => {
    const r = await getHumanMoves(replay(['e4']).fen(), 'lichess', bracket);
    expect(r.source).toBe('offline');
    expect(r.moves?.[0]?.san).toBe('e5');
  });

  it('reports no data for unknown positions', async () => {
    const r = await getHumanMoves(replay(['a4', 'h5', 'h4']).fen(), 'lichess', RATING_BRACKETS[0]!);
    expect(r).toEqual({ moves: null, source: 'none' });
  });
});

describe('masters database', () => {
  afterEach(() => vi.unstubAllGlobals());

  const sample = {
    white: 100,
    draws: 150,
    black: 50,
    moves: [
      { san: 'c5', white: 60, draws: 90, black: 30 },
      { san: 'e5', white: 40, draws: 60, black: 20 },
    ],
    topGames: [{ white: { name: 'Carlsen, Magnus' }, black: { name: 'Anand, Viswanathan' }, year: 2014 }],
  };

  it('parses move counts, game totals and a notable game', () => {
    const p = parseExplorer(sample);
    expect(p.m).toEqual([
      { san: 'c5', count: 180 },
      { san: 'e5', count: 120 },
    ]);
    expect(p.g).toBe(300);
    expect(p.top).toBe('Carlsen vs Anand, 2014');
  });

  it('fetches live grandmaster replies without a token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => sample });
    vi.stubGlobal('fetch', fetchMock);
    const r = await getHumanMoves(replay(['e4', 'c5', 'Nf3']).fen(), 'masters', bracket);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/masters?');
    expect(r.source).toBe('masters');
    expect(r.moves?.[0]?.san).toBe('c5');
    expect(r.topGame).toContain('Carlsen');
  });

  it('falls back to the offline book when the masters API fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const r = await getHumanMoves(replay(['d4']).fen(), 'masters', bracket);
    expect(r.source).toBe('offline');
  });

  it('labels the pool', () => {
    expect(poolLabel('masters', bracket)).toBe('Grandmasters');
    expect(poolLabel('lichess', bracket)).toBe(bracket.label);
  });
});
