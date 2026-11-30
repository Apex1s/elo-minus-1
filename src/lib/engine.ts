/**
 * Thin UCI wrapper around Stockfish 19 (lite, single-threaded WASM) running in a Web Worker.
 * Jobs are serialised; results are cached per FEN/depth/multipv.
 */

export interface PvLine {
  uci: string;
  /** Score in centipawns from the side to move. Mates are mapped to +/-30000. */
  cp: number;
  mate: number | null;
}

export interface Analysis {
  fen: string;
  depth: number;
  best: string | null;
  lines: PvLine[];
}

/** How strong the engine should play. Analysis for judging always uses full strength. */
export interface Strength {
  /** UCI_Elo limit (Stockfish accepts 1320 to 3190). */
  limitElo?: number;
  /** Skill Level 0 to 20, for play below 1320. */
  skill?: number;
  /** Think for this long instead of searching to a fixed depth. */
  movetime?: number;
}

/** Opponent levels for the Stockfish mode. 3800 means no limits at all. */
export const ENGINE_LEVELS: { elo: number; name: string }[] = [
  { elo: 800, name: 'Beginner' },
  { elo: 1200, name: 'Casual' },
  { elo: 1600, name: 'Club' },
  { elo: 2000, name: 'Expert' },
  { elo: 2400, name: 'Master' },
  { elo: 2800, name: 'Super GM' },
  { elo: 3200, name: 'Engine' },
  { elo: 3800, name: 'Stockfish, no limits' },
];

export function strengthFor(elo: number): { strength: Strength; depth: number } {
  if (elo >= 3800) return { strength: { movetime: 2500 }, depth: 30 };
  if (elo >= 1320) return { strength: { limitElo: Math.min(elo, 3190) }, depth: 18 };
  return { strength: { skill: elo <= 800 ? 0 : 3 }, depth: elo <= 800 ? 5 : 8 };
}

const ENGINE_URL = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`;

export function mateToCp(mate: number): number {
  return mate > 0 ? 30000 - mate * 10 : -30000 - mate * 10;
}

export class Engine {
  private worker: Worker | null = null;
  private ready: Promise<boolean>;
  private chain: Promise<unknown> = Promise.resolve();
  private listener: ((line: string) => void) | null = null;
  private cache = new Map<string, Analysis>();
  private generation = 0;
  failed = false;

  constructor() {
    this.ready = new Promise<boolean>((resolve) => {
      try {
        const w = new Worker(ENGINE_URL);
        this.worker = w;
        const timeout = setTimeout(() => {
          this.failed = true;
          resolve(false);
        }, 15000);
        w.onmessage = (e: MessageEvent) => {
          const line = typeof e.data === 'string' ? e.data : String(e.data);
          if (line === 'uciok') {
            w.postMessage('setoption name Hash value 32');
            w.postMessage('isready');
          } else if (line === 'readyok' && !this.listener) {
            clearTimeout(timeout);
            resolve(true);
          }
          this.listener?.(line);
        };
        w.onerror = (ev) => {
          ev.preventDefault();
          clearTimeout(timeout);
          this.failed = true;
          resolve(false);
        };
        w.postMessage('uci');
      } catch {
        this.failed = true;
        resolve(false);
      }
    });
  }

  whenReady(): Promise<boolean> {
    return this.ready;
  }

  /** Drops queued work (results of in-flight jobs are discarded by callers via their own run ids). */
  cancelAll(): void {
    this.generation++;
  }

  analyze(fen: string, depth = 12, multipv = 1, strength?: Strength): Promise<Analysis | null> {
    const key = `${fen}|${depth}|${multipv}`;
    // Weakened or timed play is not cached: we want variety, and it must never leak into judging.
    const hit = strength ? undefined : this.cache.get(key);
    if (hit) return Promise.resolve(hit);
    const gen = this.generation;
    const job = this.chain.then(async () => {
      if (gen !== this.generation) return null;
      const ok = await this.ready;
      if (!ok || !this.worker) return null;
      const res = await this.run(fen, depth, multipv, strength);
      if (res && !strength) this.cache.set(key, res);
      return res;
    });
    this.chain = job.catch(() => null);
    return job;
  }

  private run(fen: string, depth: number, multipv: number, strength?: Strength): Promise<Analysis | null> {
    const w = this.worker!;
    return new Promise((resolve) => {
      const lines = new Map<number, PvLine & { depth: number }>();
      const guard = setTimeout(() => w.postMessage('stop'), (strength?.movetime ?? 0) + 10000);
      this.listener = (line: string) => {
        if (line.startsWith('info') && line.includes(' pv ') && line.includes(' score ')) {
          const t = line.split(' ');
          const at = (k: string) => t.indexOf(k);
          const d = Number(t[at('depth') + 1]);
          const mpv = at('multipv') >= 0 ? Number(t[at('multipv') + 1]) : 1;
          const kind = t[at('score') + 1];
          const val = Number(t[at('score') + 2]);
          const uci = t[at('pv') + 1] ?? '';
          if (!uci) return;
          const mate = kind === 'mate' ? val : null;
          lines.set(mpv, { uci, cp: mate !== null ? mateToCp(mate) : val, mate, depth: d });
        } else if (line.startsWith('bestmove')) {
          clearTimeout(guard);
          this.listener = null;
          const best = line.split(' ')[1];
          const sorted = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ uci: v.uci, cp: v.cp, mate: v.mate }));
          if (!best || best === '(none)') {
            // No legal moves: mate or stalemate.
            resolve({ fen, depth, best: null, lines: [] });
            return;
          }
          resolve({ fen, depth, best, lines: sorted });
        }
      };
      // Strength is set on every job so a weakened opponent never affects move judging.
      const limited = strength?.limitElo !== undefined;
      w.postMessage(`setoption name UCI_LimitStrength value ${limited}`);
      if (limited) w.postMessage(`setoption name UCI_Elo value ${strength!.limitElo}`);
      w.postMessage(`setoption name Skill Level value ${strength?.skill ?? 20}`);
      w.postMessage(`setoption name MultiPV value ${multipv}`);
      w.postMessage(`position fen ${fen}`);
      w.postMessage(strength?.movetime ? `go movetime ${strength.movetime}` : `go depth ${depth}`);
    });
  }
}

let instance: Engine | null = null;

export function getEngine(): Engine {
  if (!instance) instance = new Engine();
  return instance;
}
