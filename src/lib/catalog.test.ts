import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { likelySide, loadCatalog, searchCatalog, toRepertoire } from './catalog';
import { theoryMoves, THEORY_MIN_GAMES } from './explorer';
import { buildIndex, bookMoves } from './repertoire';
import { replay } from './chessUtils';

describe('opening catalog', async () => {
  const all = await loadCatalog();

  it('covers every ECO volume with thousands of named openings', () => {
    expect(all.length).toBeGreaterThan(3500);
    for (const v of 'ABCDE') expect(all.some((e) => e.eco.startsWith(v))).toBe(true);
  });

  it('contains only legal move sequences', () => {
    for (const e of all) {
      const c = new Chess();
      for (const san of e.moves) {
        try {
          c.move(san);
        } catch {
          throw new Error(`${e.eco} ${e.name}: illegal ${san}`);
        }
      }
    }
  });

  it('finds openings by name, ECO code and moves', () => {
    expect(searchCatalog(all, 'caro kann')[0]?.name).toBe('Caro-Kann Defense');
    expect(searchCatalog(all, 'Najdorf').every((e) => e.name.includes('Najdorf'))).toBe(true);
    expect(searchCatalog(all, 'C42').every((e) => e.eco === 'C42')).toBe(true);
    expect(searchCatalog(all, 'kings indian defence').length).toBeGreaterThan(0);
    expect(searchCatalog(all, 'zzzz nothing')).toEqual([]);
  });

  it('ranks the general line before its sub-variations', () => {
    const r = searchCatalog(all, 'Ruy Lopez');
    expect(r[0]?.name).toBe('Ruy Lopez');
  });

  it('guesses the usual side from the name', () => {
    expect(likelySide({ eco: 'B10', name: 'Caro-Kann Defense', moves: ['e4', 'c6'] })).toBe('black');
    expect(likelySide({ eco: 'C60', name: 'Ruy Lopez', moves: [] })).toBe('white');
  });

  it('turns an entry into a trainable auto repertoire', () => {
    const e = searchCatalog(all, 'Caro-Kann Defense: Advance Variation')[0]!;
    const rep = toRepertoire(e, 'black');
    expect(rep.auto).toBe(true);
    expect(rep.eco).toBe(e.eco);
    const index = buildIndex(rep);
    // Black's book reply to 1.e4 is ...c6
    expect(bookMoves(index, replay(['e4']).fen()).map((b) => b.san)).toEqual(['c6']);
  });
});

describe('master theory rule', () => {
  it('keeps the top move and any move with a real share', () => {
    expect(
      theoryMoves([
        { san: 'Nf3', count: 60 },
        { san: 'Bc4', count: 25 },
        { san: 'd4', count: 10 },
        { san: 'h4', count: 5 },
      ]),
    ).toEqual(['Nf3', 'Bc4']);
  });

  it('always keeps the most played move, even when nothing reaches the share', () => {
    const spread = Array.from({ length: 20 }, (_, i) => ({ san: `m${i}`, count: 20 - i }));
    expect(theoryMoves(spread)).toEqual(['m0']);
  });

  it('has no theory for rare positions or missing data', () => {
    expect(theoryMoves([{ san: 'e4', count: THEORY_MIN_GAMES - 1 }])).toEqual([]);
    expect(theoryMoves(null)).toEqual([]);
    expect(theoryMoves([])).toEqual([]);
  });
});
