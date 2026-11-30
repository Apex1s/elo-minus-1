import { describe, expect, it } from 'vitest';
import { buildIndex, bookMoves, matchMove, starterRepertoires } from './repertoire';
import { parsePgnLines, toPgn } from './pgn';
import { replay } from './chessUtils';
import type { Repertoire } from './types';

const rep: Repertoire = {
  id: 't',
  name: 'Test',
  side: 'white',
  lines: [
    { name: 'A', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4' },
    { name: 'B', pgn: '1. e4 c5 2. Nf3 d6 3. d4' },
    { name: 'C', pgn: '1. Nf3 e5?! 2. e4 Nc6 3. Bb5' },
  ],
};

describe('parsePgnLines', () => {
  it('parses plain movetext with numbers, annotations and results', () => {
    const r = parsePgnLines('1.e4 e5 2. Nf3!? Nc6 3.Bc4 {Italian} $1 1-0');
    expect(r.errors).toEqual([]);
    expect(r.lines).toEqual([['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']]);
  });

  it('expands nested variations into separate lines', () => {
    const r = parsePgnLines('1. e4 e5 (1... c5 2. Nf3 (2. Nc3) 2... d6) 2. Nf3 Nc6');
    expect(r.lines).toEqual([
      ['e4', 'e5', 'Nf3', 'Nc6'],
      ['e4', 'c5', 'Nf3', 'd6'],
      ['e4', 'c5', 'Nc3'],
    ]);
  });

  it('handles headers, black move numbers and multiple games', () => {
    const r = parsePgnLines('[Event "x"]\n[White "y"]\n\n1. d4 d5 *\n\n[Event "z"]\n1. d4 Nf6 2. c4 1/2-1/2');
    expect(r.lines).toEqual([
      ['d4', 'd5'],
      ['d4', 'Nf6', 'c4'],
    ]);
  });

  it('reports illegal moves and drops that line', () => {
    const r = parsePgnLines('1. e4 e5 2. Ke3');
    expect(r.lines).toEqual([]);
    expect(r.errors[0]).toContain('Ke3');
  });

  it('accepts zero-style castling', () => {
    const r = parsePgnLines('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0');
    expect(r.lines[0]?.at(-1)).toBe('O-O');
  });

  it('formats back to PGN', () => {
    expect(toPgn(['e4', 'e5', 'Nf3'])).toBe('1. e4 e5 2. Nf3');
    expect(toPgn(['e5', 'Nf3'], 1)).toBe('1... e5 2. Nf3');
  });
});

describe('repertoire matching', () => {
  const index = buildIndex(rep);

  it('lists book moves at the start', () => {
    expect(bookMoves(index, replay([]).fen()).map((e) => e.san).sort()).toEqual(['Nf3', 'e4']);
  });

  it('matches a repertoire move and names its lines', () => {
    const fen = replay(['e4', 'e5']).fen();
    const m = matchMove(index, fen, 'Nf3');
    expect(m.kind).toBe('book');
    if (m.kind === 'book') expect(m.entry.lines).toContain('A');
  });

  it('flags a deviation and returns the expected moves', () => {
    const fen = replay(['e4', 'e5', 'Nf3', 'Nc6']).fen();
    const m = matchMove(index, fen, 'd4');
    expect(m.kind).toBe('deviation');
    if (m.kind === 'deviation') expect(m.expected.map((e) => e.san).sort()).toEqual(['Bb5', 'Bc4']);
  });

  it('is transposition aware (1.Nf3 e5 2.e4 Nc6 == 1.e4 e5 2.Nf3 Nc6)', () => {
    const fen = replay(['Nf3', 'e5', 'e4', 'Nc6']).fen();
    const sans = bookMoves(index, fen).map((e) => e.san).sort();
    expect(sans).toEqual(['Bb5', 'Bc4']);
  });

  it('reports off-book after the line ends', () => {
    const fen = replay(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']).fen();
    expect(matchMove(index, fen, 'c3').kind).toBe('offbook');
  });

  it('exposes opponent replies too', () => {
    const fen = replay(['e4']).fen();
    expect(bookMoves(index, fen).map((e) => e.san).sort()).toEqual(['c5', 'e5']);
  });
});

describe('starter repertoires', () => {
  const reps = starterRepertoires();

  it('ships the five opening families with 3-5 lines each', () => {
    expect(reps.map((r) => r.id)).toEqual(['italian', 'najdorf', 'queens-gambit', 'london', 'french']);
    for (const r of reps) {
      expect(r.lines.length).toBeGreaterThanOrEqual(3);
      expect(r.lines.length).toBeLessThanOrEqual(5);
    }
  });

  it('contains only legal lines', () => {
    for (const r of reps) {
      for (const l of r.lines) {
        const parsed = parsePgnLines(l.pgn);
        expect(parsed.errors, `${r.name} / ${l.name}`).toEqual([]);
        expect(parsed.lines.length).toBe(1);
        expect(parsed.lines[0]!.length).toBeGreaterThanOrEqual(16);
      }
    }
  });
});
