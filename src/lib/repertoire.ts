import { Chess } from 'chess.js';
import { fenKey } from './chessUtils';
import { parsePgnLines } from './pgn';
import type { Repertoire } from './types';
import starter from '../data/repertoires.json';
import { loadJSON, saveJSON } from './storage';

export interface BookEntry {
  san: string;
  /** Names of the repertoire lines that use this move here. */
  lines: string[];
}

/** Position key -> moves played there by any line. Transposition-aware. */
export type RepertoireIndex = Map<string, BookEntry[]>;

export function buildIndex(rep: Repertoire): RepertoireIndex {
  const index: RepertoireIndex = new Map();
  for (const line of rep.lines) {
    const parsed = parsePgnLines(line.pgn);
    for (const sans of parsed.lines) {
      const c = new Chess();
      for (const san of sans) {
        const key = fenKey(c.fen());
        const entries = index.get(key) ?? [];
        let e = entries.find((x) => x.san === san);
        if (!e) {
          e = { san, lines: [] };
          entries.push(e);
        }
        if (!e.lines.includes(line.name)) e.lines.push(line.name);
        index.set(key, entries);
        c.move(san);
      }
    }
  }
  return index;
}

export function bookMoves(index: RepertoireIndex, fen: string): BookEntry[] {
  return index.get(fenKey(fen)) ?? [];
}

export type MatchResult =
  | { kind: 'book'; entry: BookEntry }
  | { kind: 'deviation'; expected: BookEntry[] }
  | { kind: 'offbook' };

/** Checks the player's move against the repertoire in the given position. */
export function matchMove(index: RepertoireIndex, fen: string, san: string): MatchResult {
  const expected = bookMoves(index, fen);
  if (expected.length === 0) return { kind: 'offbook' };
  const hit = expected.find((e) => e.san === san);
  return hit ? { kind: 'book', entry: hit } : { kind: 'deviation', expected };
}

const KEY = 'gr.repertoires.v1';

export function starterRepertoires(): Repertoire[] {
  return structuredClone(starter as Repertoire[]);
}

export function loadRepertoires(): Repertoire[] {
  const saved = loadJSON<Repertoire[] | null>(KEY, null);
  return Array.isArray(saved) && saved.length ? saved : starterRepertoires();
}

export function saveRepertoires(reps: Repertoire[]): void {
  saveJSON(KEY, reps);
}

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'opening';
}
