import { toPgn } from './pgn';
import { slugify } from './repertoire';
import type { Repertoire, Side } from './types';

/** One named opening from the Lichess catalog: ECO code, name, SAN moves. */
export interface CatalogEntry {
  eco: string;
  name: string;
  moves: string[];
}

let cache: Promise<CatalogEntry[]> | null = null;

/** Loads the full catalog (about 3,900 openings) on demand, so it stays out of the first page load. */
export function loadCatalog(): Promise<CatalogEntry[]> {
  cache ??= import('../data/openings.json').then((m) =>
    (m.default as [string, string, string][]).map(([eco, name, moves]) => ({ eco, name, moves: moves.split(' ') })),
  );
  return cache;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/defence/g, 'defense')
    .replace(/[^a-z0-9.+# ]/g, ' ');
}

/**
 * Search by name, ECO code or moves. Every word must match. Shorter (more general) lines rank first,
 * then exact-prefix name matches.
 */
export function searchCatalog(entries: readonly CatalogEntry[], query: string, limit = 12): CatalogEntry[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { e: CatalogEntry; score: number }[] = [];
  for (const e of entries) {
    const hay = `${norm(e.name)} ${e.eco.toLowerCase()} ${norm(e.moves.join(' '))}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const name = norm(e.name);
    let score = e.moves.length;
    if (name.startsWith(words.join(' '))) score -= 50;
    if (e.eco.toLowerCase() === words[0]) score -= 30;
    if (!e.name.includes(':')) score -= 10;
    scored.push({ e, score });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((s) => s.e);
}

/** A side that usually "owns" the opening, judged from its name. Only a default; you can pick either. */
export function likelySide(e: CatalogEntry): Side {
  return /defen[cs]e|declined|accepted|countergambit|counter-gambit/i.test(e.name) ? 'black' : 'white';
}

/**
 * Turns a catalog entry into a trainable repertoire. The named line is the fixed part;
 * after it, `auto` makes the run treat the master-game main line as your book.
 */
export function toRepertoire(e: CatalogEntry, side: Side): Repertoire {
  const [family, variation] = e.name.split(':').map((s) => s.trim());
  return {
    id: `eco-${e.eco.toLowerCase()}-${slugify(e.name)}`,
    name: e.name,
    side,
    eco: e.eco,
    auto: true,
    blurb: `${e.eco}${variation ? `, ${family}` : ''}. ${toPgn(e.moves)}`,
    lines: [{ name: e.name, pgn: toPgn(e.moves) }],
  };
}
