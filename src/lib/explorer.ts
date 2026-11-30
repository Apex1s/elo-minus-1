import { Chess } from 'chess.js';
import { fenKey } from './chessUtils';
import type { MoveCount } from './types';
import { keysWithPrefix, loadJSON, removeKey, saveJSON } from './storage';
import fallback from '../data/fallbackBook.json';

export interface RatingBracket {
  id: string;
  label: string;
  /** Lichess rating bucket lower bounds. */
  ratings: number[];
}

export const RATING_BRACKETS: RatingBracket[] = [
  { id: 'club', label: '1000 to 1400', ratings: [1000, 1200] },
  { id: 'inter', label: '1400 to 1800', ratings: [1400, 1600] },
  { id: 'strong', label: '1800 to 2200', ratings: [1800, 2000] },
  { id: 'expert', label: '2200+', ratings: [2200, 2500] },
];

/**
 * Who you play: Lichess players at a rating, over-the-board master games (2200+ FIDE),
 * or Stockfish at a fixed strength (800 up to 3800, which is the engine with no limits).
 */
export type OpponentPool = 'lichess' | 'masters' | 'engine';

export function poolLabel(pool: OpponentPool, bracket: RatingBracket, engineElo = 2000): string {
  if (pool === 'masters') return 'Grandmasters';
  if (pool === 'engine') return `Stockfish ${engineElo}`;
  return bracket.label;
}

export type HumanSource = 'lichess' | 'masters' | 'cache' | 'offline' | 'none';

export interface HumanMoves {
  moves: MoveCount[] | null;
  source: HumanSource;
  /** Games played from this position in the database. */
  games?: number;
  /** A notable game that reached this position, e.g. "Carlsen - Anand, 2014". */
  topGame?: string;
}

interface Cached {
  t: number;
  m: MoveCount[];
  g?: number;
  top?: string;
}

const TOKEN_KEY = 'gr.lichessToken';
const CACHE_PREFIX = 'gr.ex.';
const MAX_CACHE = 600;

export function getToken(): string {
  const saved = loadJSON<string>(TOKEN_KEY, '');
  return (saved || import.meta.env.VITE_LICHESS_TOKEN || '').trim();
}

export function setToken(token: string): void {
  if (token.trim()) saveJSON(TOKEN_KEY, token.trim());
  else removeKey(TOKEN_KEY);
  rejected = false;
}

/** Set when Lichess rejects us this session; stops repeat requests. */
let rejected = false;

export function liveAvailable(): boolean {
  return !!getToken() && !rejected;
}

// ---- Offline book: SAN paths -> position keys (transposition aware) ----
let offline: Map<string, MoveCount[]> | null = null;

function offlineIndex(): Map<string, MoveCount[]> {
  if (offline) return offline;
  offline = new Map();
  const positions = (fallback as { positions: Record<string, Record<string, number>> }).positions;
  for (const [path, replies] of Object.entries(positions)) {
    const c = new Chess();
    try {
      for (const san of path.split(' ').filter(Boolean)) c.move(san);
    } catch {
      continue;
    }
    // Several paths can transpose into one position: merge their replies.
    const key = fenKey(c.fen());
    const moves: MoveCount[] = offline.get(key) ?? [];
    for (const [san, count] of Object.entries(replies)) {
      try {
        const norm = new Chess(c.fen()).move(san).san;
        const prev = moves.find((m) => m.san === norm);
        if (prev) prev.count = Math.max(prev.count, count);
        else moves.push({ san: norm, count });
      } catch {
        /* skip illegal entry */
      }
    }
    moves.sort((a, b) => b.count - a.count);
    offline.set(key, moves);
  }
  return offline;
}

export function offlineMoves(fen: string): MoveCount[] | null {
  return offlineIndex().get(fenKey(fen)) ?? null;
}

// ---- Live explorer with localStorage cache ----
interface ExplorerMove {
  san: string;
  white: number;
  draws: number;
  black: number;
}

interface ExplorerPlayer {
  name?: string;
}

interface ExplorerResponse {
  white?: number;
  draws?: number;
  black?: number;
  moves?: ExplorerMove[];
  topGames?: { white?: ExplorerPlayer; black?: ExplorerPlayer; year?: number }[];
}

function cacheKey(fen: string, pool: OpponentPool, bracket: RatingBracket): string {
  return `${CACHE_PREFIX}${pool === 'masters' ? 'masters' : bracket.id}.${fenKey(fen)}`;
}

function readCache(key: string): Cached | null {
  const v = loadJSON<Cached | null>(key, null);
  return v && Array.isArray(v.m) ? v : null;
}

function writeCache(key: string, value: Cached): void {
  if (!saveJSON(key, value) || Math.random() < 0.05) pruneCache();
}

function pruneCache(): void {
  const keys = keysWithPrefix(CACHE_PREFIX);
  if (keys.length <= MAX_CACHE) return;
  const dated = keys.map((k) => ({ k, t: loadJSON<{ t: number }>(k, { t: 0 }).t })).sort((a, b) => a.t - b.t);
  for (const { k } of dated.slice(0, keys.length - MAX_CACHE / 2)) removeKey(k);
}

/** Masters requests back off for a while after a rate-limit or network failure. */
let mastersPausedUntil = 0;

function surname(name?: string): string {
  if (!name) return '?';
  return name.split(',')[0]!.trim();
}

export function parseExplorer(data: ExplorerResponse): Omit<Cached, 't'> {
  const m = (data.moves ?? []).map((x) => ({ san: x.san, count: x.white + x.draws + x.black }));
  const g = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
  const tg = data.topGames?.[0];
  const top = tg ? `${surname(tg.white?.name)} vs ${surname(tg.black?.name)}${tg.year ? `, ${tg.year}` : ''}` : undefined;
  return { m, g, top };
}

async function fetchLive(fen: string, pool: OpponentPool, bracket: RatingBracket): Promise<Omit<Cached, 't'> | null> {
  const token = getToken();
  let url: string;
  if (pool === 'engine') return null;
  if (pool === 'masters') {
    if (Date.now() < mastersPausedUntil) return null;
    url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=12&topGames=1`;
  } else {
    if (!token || rejected) return null;
    url =
      'https://explorer.lichess.ovh/lichess?variant=standard' +
      `&fen=${encodeURIComponent(fen)}` +
      `&ratings=${bracket.ratings.join(',')}` +
      '&speeds=blitz,rapid&moves=12&topGames=0&recentGames=0';
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: ctrl.signal });
    if (pool === 'lichess' && (res.status === 401 || res.status === 403)) {
      rejected = true;
      return null;
    }
    if (!res.ok) {
      if (pool === 'masters') mastersPausedUntil = Date.now() + 60_000;
      return null;
    }
    return parseExplorer((await res.json()) as ExplorerResponse);
  } catch {
    if (pool === 'masters') mastersPausedUntil = Date.now() + 30_000;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reply frequencies for a position: cache -> live Lichess explorer (masters needs no token,
 * Lichess-player data does) -> bundled offline book. Never throws.
 */
export async function getHumanMoves(fen: string, pool: OpponentPool, bracket: RatingBracket): Promise<HumanMoves> {
  const key = cacheKey(fen, pool, bracket);
  const cached = readCache(key);
  if (cached) return { moves: cached.m, source: 'cache', games: cached.g, topGame: cached.top };
  const live = await fetchLive(fen, pool, bracket);
  if (live) {
    writeCache(key, { t: Date.now(), ...live });
    if (live.m.length) return { moves: live.m, source: pool === 'masters' ? 'masters' : 'lichess', games: live.g, topGame: live.top };
    // Database knows this position but nobody played on from it: let the engine take over.
    return { moves: null, source: 'none' };
  }
  const off = offlineMoves(fen);
  if (off) return { moves: off, source: 'offline' };
  return { moves: null, source: 'none' };
}

/** A position needs at least this many master games before its moves count as theory. */
export const THEORY_MIN_GAMES = 12;
/** A move is theory if masters chose it in at least this share of games (the top move always counts). */
export const THEORY_MIN_SHARE = 0.15;

/**
 * Which moves count as "book" in a position, from database counts: the most played move,
 * plus any other move with a real share of the games. Empty when the position is too rare.
 */
export function theoryMoves(moves: readonly MoveCount[] | null): string[] {
  if (!moves || moves.length === 0) return [];
  const total = moves.reduce((s, m) => s + m.count, 0);
  if (total < THEORY_MIN_GAMES) return [];
  const sorted = [...moves].sort((a, b) => b.count - a.count);
  return sorted.filter((m, i) => i === 0 || m.count / total >= THEORY_MIN_SHARE).map((m) => m.san);
}

/** Master-game theory for a position (live masters database, cached; offline book as a fallback). */
export async function getTheory(fen: string): Promise<string[]> {
  const r = await getHumanMoves(fen, 'masters', RATING_BRACKETS[0]!);
  return theoryMoves(r.moves);
}

export function clearExplorerCache(): void {
  for (const k of keysWithPrefix(CACHE_PREFIX)) removeKey(k);
}
