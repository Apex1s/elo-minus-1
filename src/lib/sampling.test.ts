import { describe, expect, it } from 'vitest';
import { buildCandidates, leakPressure, weightedSample } from './sampling';
import { recordFail, recordSuccess } from './leaks';
import type { Leak } from './types';

function seq(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length]!;
}

function leak(path: string[], weight: number): Leak {
  return { key: path.join(' '), fen: '', path, openingId: 'x', side: 'white', myMove: '', correctMove: '', reason: 'book', fails: 1, weight, lastSeen: 0 };
}

describe('weightedSample', () => {
  const items = [
    { id: 'a', weight: 1 },
    { id: 'b', weight: 3 },
    { id: 'c', weight: 0 },
  ];

  it('picks by cumulative weight', () => {
    expect(weightedSample(items, () => 0)?.id).toBe('a');
    expect(weightedSample(items, () => 0.24)?.id).toBe('a');
    expect(weightedSample(items, () => 0.26)?.id).toBe('b');
    expect(weightedSample(items, () => 0.9999)?.id).toBe('b');
  });

  it('never picks zero-weight items', () => {
    const rng = seq(0, 0.1, 0.5, 0.75, 0.99);
    for (let i = 0; i < 50; i++) expect(weightedSample(items, rng)?.id).not.toBe('c');
  });

  it('returns null for empty or all-zero input', () => {
    expect(weightedSample([])).toBeNull();
    expect(weightedSample([{ weight: 0 }])).toBeNull();
  });

  it('approximates the distribution', () => {
    let s = 42;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 20000; i++) counts[weightedSample(items, rng)!.id as 'a' | 'b' | 'c']++;
    expect(counts.a / 20000).toBeGreaterThan(0.22);
    expect(counts.a / 20000).toBeLessThan(0.28);
    expect(counts.c).toBe(0);
  });
});

describe('leakPressure', () => {
  const leaks = [leak(['e4', 'e5', 'Nf3'], 2), leak(['e4', 'c5'], 1), leak(['d4'], 5)];
  it('sums weights of leaks inside the subtree', () => {
    expect(leakPressure(leaks, ['e4'])).toBe(3);
    expect(leakPressure(leaks, ['e4', 'e5'])).toBe(2);
    expect(leakPressure(leaks, ['c4'])).toBe(0);
    expect(leakPressure(leaks, [])).toBe(8);
  });
});

describe('buildCandidates', () => {
  const human = [
    { san: 'e5', count: 600 },
    { san: 'c5', count: 300 },
    { san: 'e6', count: 90 },
    { san: 'a5', count: 10 },
  ];

  it('restricts to book replies when the repertoire has them', () => {
    const c = buildCandidates(human, ['e5', 'c5'], [], ['e4']);
    expect(c.map((x) => x.san)).toEqual(['e5', 'c5']);
    expect(c[0]!.weight).toBeCloseTo(2 / 3);
    expect(c.every((x) => x.inBook)).toBe(true);
  });

  it('gives book replies unknown to humans a small floor weight', () => {
    const c = buildCandidates(human, ['e5', 'b6'], [], ['e4']);
    const b6 = c.find((x) => x.san === 'b6')!;
    expect(b6.weight).toBeGreaterThan(0);
    expect(b6.weight).toBeLessThan(0.05);
  });

  it('uses popular human moves off-book and drops rare ones', () => {
    const c = buildCandidates(human, [], [], ['e4']);
    expect(c.map((x) => x.san)).toEqual(['e5', 'c5', 'e6']);
    expect(c.some((x) => x.inBook)).toBe(false);
  });

  it('works with no human data', () => {
    expect(buildCandidates(null, ['e5'], [], ['e4'])[0]!.weight).toBe(1);
    expect(buildCandidates(null, [], [], ['e4'])).toEqual([]);
  });

  it('boosts branches leading to leaks', () => {
    const leaks = [leak(['e4', 'c5', 'Nf3'], 4)];
    const plain = buildCandidates(human, ['e5', 'c5'], [], ['e4']);
    const boosted = buildCandidates(human, ['e5', 'c5'], leaks, ['e4']);
    const share = (cs: typeof plain, san: string) => cs.find((x) => x.san === san)!.weight / cs.reduce((s, x) => s + x.weight, 0);
    expect(share(boosted, 'c5')).toBeGreaterThan(share(plain, 'c5') * 2);
  });
});

describe('leak spaced repetition', () => {
  const base = { fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', path: ['e4'], openingId: 'o', side: 'black' as const, myMove: 'a5', correctMove: 'c5', reason: 'book' as const };

  it('accumulates fails and weight', () => {
    let l = recordFail([], base, 1);
    l = recordFail(l, base, 2);
    expect(l).toHaveLength(1);
    expect(l[0]!.fails).toBe(2);
    expect(l[0]!.weight).toBe(2);
    expect(l[0]!.lastSeen).toBe(2);
  });

  it('halves weight on success but keeps fails', () => {
    let l = recordFail(recordFail([], base), base);
    l = recordSuccess(l, base.fen, 'o', 'black');
    expect(l[0]!.weight).toBe(1);
    expect(l[0]!.fails).toBe(2);
  });

  it('keeps sides and openings separate', () => {
    const l = recordFail(recordFail([], base), { ...base, side: 'white' });
    expect(l).toHaveLength(2);
  });
});
