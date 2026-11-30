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
  { id: 'club', label: '1000–1400', ratings: [1000, 1200] },
  { id: 'inter', label: '1400–1800', ratings: [1400, 1600] },
  { id: 'strong', label: '1800–2200', ratings: [1800, 2000] },
  { id: 'expert', label: '2200+', ratings: [2200, 2500] },
];

export type HumanSource = 'lichess' | 'cache' | 'offline' | 'none';

export interface HumanMoves {
  moves: MoveCount[] | null;
  source: HumanSource;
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

function cacheKey(fen: string, bracket: RatingBracket): string {
  return `${CACHE_PREFIX}${bracket.id}.${fenKey(fen)}`;
}

function readCache(fen: string, bracket: RatingBracket): MoveCount[] | null {
  const v = loadJSON<{ t: number; m: MoveCount[] } | null>(cacheKey(fen, bracket), null);
  return v && Array.isArray(v.m) ? v.m : null;
}

function writeCache(fen: string, bracket: RatingBracket, moves: MoveCount[]): void {
  if (!saveJSON(cacheKey(fen, bracket), { t: Date.now(), m: moves }) || Math.random() < 0.05) pruneCache();
}

function pruneCache(): void {
  const keys = keysWithPrefix(CACHE_PREFIX);
  if (keys.length <= MAX_CACHE) return;
  const dated = keys.map((k) => ({ k, t: loadJSON<{ t: number }>(k, { t: 0 }).t })).sort((a, b) => a.t - b.t);
  for (const { k } of dated.slice(0, keys.length - MAX_CACHE / 2)) removeKey(k);
}

async function fetchLive(fen: string, bracket: RatingBracket): Promise<MoveCount[] | null> {
  const token = getToken();
  if (!token || rejected) return null;
  const url =
    'https://explorer.lichess.ovh/lichess?variant=standard' +
    `&fen=${encodeURIComponent(fen)}` +
    `&ratings=${bracket.ratings.join(',')}` +
    '&speeds=blitz,rapid&moves=12&topGames=0&recentGames=0';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) {
      rejected = true;
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { moves?: ExplorerMove[] };
    return (data.moves ?? []).map((m) => ({ san: m.san, count: m.white + m.draws + m.black }));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Human reply frequencies for a position: cache -> live Lichess (if a token is set)
 * -> bundled offline book. Never throws.
 */
export async function getHumanMoves(fen: string, bracket: RatingBracket): Promise<HumanMoves> {
  const cached = readCache(fen, bracket);
  if (cached) return { moves: cached, source: 'cache' };
  const live = await fetchLive(fen, bracket);
  if (live && live.length) {
    writeCache(fen, bracket, live);
    return { moves: live, source: 'lichess' };
  }
  const off = offlineMoves(fen);
  if (off) return { moves: off, source: 'offline' };
  return { moves: null, source: 'none' };
}

export function clearExplorerCache(): void {
  for (const k of keysWithPrefix(CACHE_PREFIX)) removeKey(k);
}
