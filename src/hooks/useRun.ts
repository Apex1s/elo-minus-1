import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import { buildIndex, bookMoves, matchMove, type RepertoireIndex } from '../lib/repertoire';
import { buildCandidates, weightedSample } from '../lib/sampling';
import { getHumanMoves, type HumanSource, type RatingBracket } from '../lib/explorer';
import { getEngine, type Analysis } from '../lib/engine';
import { centipawnLoss, finalScore, BLUNDER_CP, MAX_MOVES, movePoints, multiplier, START_LIVES } from '../lib/scoring';
import { loadLeaks, recordFail, recordSuccess, saveLeaks } from '../lib/leaks';
import { saveRun } from '../lib/runs';
import { fenKey, sideToMove, uciOf, uciToSan } from '../lib/chessUtils';
import { play } from '../lib/sound';
import type { Leak, Repertoire, RunRecord, Side } from '../lib/types';

export type Phase = 'idle' | 'opponent' | 'mine' | 'checking' | 'feedback' | 'over';
export type Verdict = 'pending' | 'book' | 'engine' | 'fix' | 'opp';

export interface PlyEntry {
  san: string;
  verdict: Verdict;
  /** For corrected moves: what the player actually tried. */
  missed?: string;
}

export interface Feedback {
  id: number;
  kind: 'good' | 'bad' | 'info';
  title: string;
  detail?: string;
}

export interface RunMiss {
  path: string[];
  fen: string;
  myMove: string;
  correctMove: string;
  reason: 'book' | 'engine';
  text: string;
}

export interface RunState {
  phase: Phase;
  fen: string;
  plies: PlyEntry[];
  lives: number;
  streak: number;
  bestStreak: number;
  points: number;
  myMoves: number;
  correct: number;
  mistakes: number;
  lastMove: { from: string; to: string } | null;
  /** White-POV eval in centipawns. */
  evalCp: number | null;
  evalMate: number | null;
  source: HumanSource | 'engine' | 'book' | null;
  inBook: boolean;
  feedback: Feedback | null;
  misses: RunMiss[];
  pulse: number;
  result: (RunRecord & { endReason: 'depth' | 'lives' | 'gameover' | 'quit' }) | null;
}

export interface RunConfig {
  rep: Repertoire;
  side: Side;
  bracket: RatingBracket;
}

const START_FEN = new Chess().fen();

function initial(): RunState {
  return {
    phase: 'idle',
    fen: START_FEN,
    plies: [],
    lives: START_LIVES,
    streak: 0,
    bestStreak: 0,
    points: 0,
    myMoves: 0,
    correct: 0,
    mistakes: 0,
    lastMove: null,
    evalCp: null,
    evalMate: null,
    source: null,
    inBook: true,
    feedback: null,
    misses: [],
    pulse: 0,
    result: null,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function whitePov(a: Analysis | null): { cp: number | null; mate: number | null } {
  const top = a?.lines[0];
  if (!a || !top) return { cp: null, mate: null };
  const sign = sideToMove(a.fen) === 'white' ? 1 : -1;
  return { cp: top.cp * sign, mate: top.mate !== null ? top.mate * sign : null };
}

function fmtPawns(cp: number): string {
  return (cp / 100).toFixed(1);
}

export function useRun() {
  const [state, setState] = useState<RunState>(initial);
  /** Source of truth for async logic; `state` mirrors it for rendering. */
  const stateRef = useRef(state);

  const game = useRef(new Chess());
  const cfg = useRef<RunConfig | null>(null);
  const index = useRef<RepertoireIndex>(new Map());
  const leaks = useRef<Leak[]>([]);
  const runId = useRef(0);
  const prefetch = useRef<Promise<Analysis | null> | null>(null);
  const feedbackId = useRef(0);
  const ended = useRef(false);

  const patch = useCallback((p: Partial<RunState> | ((s: RunState) => Partial<RunState>)) => {
    const cur = stateRef.current;
    const next = { ...cur, ...(typeof p === 'function' ? p(cur) : p) };
    stateRef.current = next;
    setState(next);
  }, []);

  const say = useCallback(
    (kind: Feedback['kind'], title: string, detail?: string) => {
      feedbackId.current++;
      patch({ feedback: { id: feedbackId.current, kind, title, detail } });
    },
    [patch],
  );

  const sanPath = () => game.current.history();

  const finish = useCallback(
    (endReason: 'depth' | 'lives' | 'gameover' | 'quit') => {
      if (ended.current || !cfg.current) return;
      ended.current = true;
      const s = stateRef.current;
      const c = cfg.current;
      const score = finalScore(s.points, s.myMoves, s.bestStreak);
      const rec: RunRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: Date.now(),
        openingId: c.rep.id,
        openingName: c.rep.name,
        side: c.side,
        rating: c.bracket.label,
        score,
        depth: s.myMoves,
        correct: s.correct,
        mistakes: s.mistakes,
        bestStreak: s.bestStreak,
      };
      if (s.myMoves > 0) saveRun(rec);
      play('over');
      patch({ phase: 'over', result: { ...rec, endReason } });
    },
    [patch],
  );

  const prepareMyTurn = useCallback(
    (id: number) => {
      const fen = game.current.fen();
      const p = getEngine().analyze(fen, 12);
      prefetch.current = p;
      patch({ phase: 'mine', fen });
      void p.then((a) => {
        if (id !== runId.current || game.current.fen() !== fen) return;
        const e = whitePov(a);
        if (e.cp !== null) patch({ evalCp: e.cp, evalMate: e.mate });
      });
    },
    [patch],
  );

  const isGameOver = () => game.current.isGameOver();

  const opponentTurn = useCallback(
    async (id: number) => {
      const c = cfg.current;
      if (!c) return;
      patch({ phase: 'opponent' });
      const fen = game.current.fen();
      const path = sanPath();
      const book = bookMoves(index.current, fen).map((e) => e.san);
      const [human] = await Promise.all([getHumanMoves(fen, c.bracket), sleep(380)]);
      if (id !== runId.current) return;

      const myLeaks = leaks.current.filter((l) => l.openingId === c.rep.id && l.side === c.side);
      const cands = buildCandidates(human.moves, book, myLeaks, path);
      let pick = weightedSample(cands)?.san ?? null;
      let source: RunState['source'] = pick ? (book.length && human.source === 'none' ? 'book' : human.source) : null;

      if (!pick) {
        const a = await getEngine().analyze(fen, 10, 3);
        if (id !== runId.current) return;
        const lines = a?.lines ?? [];
        const top = lines[0];
        if (top) {
          const good = lines.filter((l) => l.cp >= top.cp - 35);
          const choice = good[Math.floor(Math.random() * good.length)] ?? top;
          pick = uciToSan(fen, choice.uci);
          source = 'engine';
        }
      }
      if (!pick) {
        // Engine unavailable and no data: any legal move keeps the app alive.
        const legal = game.current.moves();
        pick = legal[Math.floor(Math.random() * legal.length)] ?? null;
        source = 'engine';
      }
      if (!pick) {
        finish('gameover');
        return;
      }
      const m = game.current.move(pick);
      play('move');
      const inBook = bookMoves(index.current, game.current.fen()).length > 0;
      patch((s) => ({
        fen: game.current.fen(),
        lastMove: { from: m.from, to: m.to },
        plies: [...s.plies, { san: m.san, verdict: 'opp' }],
        source,
        inBook,
      }));
      if (isGameOver()) {
        finish('gameover');
        return;
      }
      prepareMyTurn(id);
    },
    [finish, patch, prepareMyTurn],
  );

  const afterMyMove = useCallback(
    (id: number, movesDone: number, livesLeft: number) => {
      if (id !== runId.current) return;
      if (livesLeft <= 0) return finish('lives');
      if (movesDone >= MAX_MOVES) return finish('depth');
      if (isGameOver()) return finish('gameover');
      void opponentTurn(id);
    },
    [finish, opponentTurn],
  );

  const start = useCallback(
    (config: RunConfig) => {
      runId.current++;
      const id = runId.current;
      getEngine().cancelAll();
      ended.current = false;
      cfg.current = config;
      index.current = buildIndex(config.rep);
      leaks.current = loadLeaks();
      game.current = new Chess();
      prefetch.current = null;
      const s: RunState = { ...initial(), phase: 'opponent' };
      stateRef.current = s;
      setState(s);
      if (config.side === 'white') prepareMyTurn(id);
      else void opponentTurn(id);
    },
    [opponentTurn, prepareMyTurn],
  );

  const quit = useCallback(() => {
    if (stateRef.current.phase === 'idle' || stateRef.current.phase === 'over') return;
    runId.current++;
    finish('quit');
  }, [finish]);

  const reset = useCallback(() => {
    runId.current++;
    cfg.current = null;
    stateRef.current = initial();
    setState(stateRef.current);
  }, []);

  /** Returns true if the move was legal and accepted for judging. */
  const tryMove = useCallback(
    (from: string, to: string): boolean => {
      const c = cfg.current;
      if (!c || stateRef.current.phase !== 'mine') return false;
      const fenBefore = game.current.fen();
      if (sideToMove(fenBefore) !== c.side) return false;
      let m: Move;
      try {
        m = game.current.move({ from, to, promotion: 'q' });
      } catch {
        return false;
      }
      const id = runId.current;
      const path = game.current.history().slice(0, -1);
      const fenAfter = game.current.fen();
      play('move');
      patch((s) => ({ phase: 'checking', fen: fenAfter, lastMove: { from: m.from, to: m.to }, plies: [...s.plies, { san: m.san, verdict: 'pending' }] }));

      void (async () => {
        const match = matchMove(index.current, fenBefore, m.san);
        let verdict: { ok: true; how: 'book' | 'engine'; note?: string } | { ok: false; correct: string; reason: 'book' | 'engine'; title: string; detail: string };

        if (match.kind === 'book') {
          verdict = { ok: true, how: 'book', note: match.entry.lines[0] };
        } else if (match.kind === 'deviation') {
          const exp = match.expected[0]!;
          const others = match.expected.slice(1).map((e) => e.san);
          verdict = {
            ok: false,
            correct: exp.san,
            reason: 'book',
            title: `Book move: ${exp.san}`,
            detail: `${m.san} leaves your repertoire (${exp.lines[0]})${others.length ? ` · also: ${others.join(', ')}` : ''}.`,
          };
        } else {
          const before = await (prefetch.current ?? getEngine().analyze(fenBefore, 12));
          if (id !== runId.current) return;
          const best = before?.best ?? null;
          const bestLine = before?.lines[0];
          if (!before || !best || !bestLine) {
            verdict = { ok: true, how: 'engine', note: 'engine unavailable' };
          } else if (best === uciOf(m)) {
            verdict = { ok: true, how: 'engine', note: 'engine top choice' };
          } else {
            const after = await getEngine().analyze(fenAfter, 12);
            if (id !== runId.current) return;
            const afterTop = after?.lines[0];
            const mine = game.current.isCheckmate() ? 30000 : afterTop ? -afterTop.cp : bestLine.cp;
            const loss = centipawnLoss(bestLine.cp, mine);
            const e = whitePov(after);
            if (e.cp !== null) patch({ evalCp: e.cp, evalMate: e.mate });
            if (loss >= BLUNDER_CP) {
              const bestSan = uciToSan(fenBefore, best) ?? best;
              verdict = {
                ok: false,
                correct: bestSan,
                reason: 'engine',
                title: `Engine: ${bestSan}`,
                detail: loss >= 20000 ? `${m.san} walks into mate.` : `${m.san} drops ${fmtPawns(loss)} pawns vs the best move.`,
              };
            } else {
              verdict = { ok: true, how: 'engine', note: loss > 30 ? `-${fmtPawns(loss)} but playable` : 'solid' };
            }
          }
        }
        if (id !== runId.current) return;

        if (verdict.ok) {
          const s = stateRef.current;
          const streak = s.streak + 1;
          const pts = movePoints(streak);
          const movesDone = s.myMoves + 1;
          leaks.current = recordSuccess(leaks.current, fenBefore, c.rep.id, c.side);
          saveLeaks(leaks.current);
          const comboUp = multiplier(streak) > multiplier(streak - 1);
          play(comboUp ? 'combo' : 'good');
          const how = verdict.how;
          const next = {
            streak,
            bestStreak: Math.max(s.bestStreak, streak),
            points: s.points + pts,
            correct: s.correct + 1,
            myMoves: movesDone,
            pulse: s.pulse + 1,
            plies: s.plies.map((p, i) => (i === s.plies.length - 1 ? { ...p, verdict: how } : p)),
          };
          stateRef.current = { ...s, ...next };
          patch(next);
          say('good', `+${pts}${comboUp ? `  ·  x${multiplier(streak)} combo!` : ''}`, how === 'book' ? `Book · ${verdict.note ?? ''}` : `Off-book · ${verdict.note ?? 'engine approves'}`);
          afterMyMove(id, movesDone, s.lives);
          return;
        }

        // ---- Mistake ----
        const s = stateRef.current;
        const lives = s.lives - 1;
        const movesDone = s.myMoves + 1;
        leaks.current = recordFail(leaks.current, { fen: fenBefore, path, openingId: c.rep.id, side: c.side, myMove: m.san, correctMove: verdict.correct, reason: verdict.reason });
        saveLeaks(leaks.current);
        play('bad');
        const miss: RunMiss = { path, fen: fenBefore, myMove: m.san, correctMove: verdict.correct, reason: verdict.reason, text: verdict.detail };
        const next = {
          phase: 'feedback' as const,
          lives,
          streak: 0,
          mistakes: s.mistakes + 1,
          myMoves: movesDone,
          misses: [...s.misses, miss],
        };
        stateRef.current = { ...s, ...next };
        patch(next);
        say('bad', verdict.title, verdict.detail);

        await sleep(1150);
        if (id !== runId.current) return;
        // Take back and play the right move so the run continues down the correct path.
        game.current.undo();
        const fix = game.current.move(verdict.correct);
        const fixed = {
          fen: game.current.fen(),
          lastMove: { from: fix.from, to: fix.to },
          plies: [...stateRef.current.plies.slice(0, -1), { san: fix.san, verdict: 'fix' as const, missed: m.san }],
        };
        stateRef.current = { ...stateRef.current, ...fixed };
        patch(fixed);
        afterMyMove(id, movesDone, lives);
      })();
      return true;
    },
    [afterMyMove, patch, say],
  );

  useEffect(() => () => {
    runId.current++;
  }, []);

  return { state, start, tryMove, quit, reset, game, fenKey };
}
