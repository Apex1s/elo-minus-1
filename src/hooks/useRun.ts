import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import { buildIndex, bookMoves, matchMove, type RepertoireIndex } from '../lib/repertoire';
import { buildCandidates, weightedSample } from '../lib/sampling';
import { getHumanMoves, getTheory, poolLabel, type HumanSource, type OpponentPool, type RatingBracket } from '../lib/explorer';
import { getEngine, strengthFor, type Analysis } from '../lib/engine';
import { BOOK_LEAVE_COST, centipawnLoss, finalScore, gradeMove, HEART_COST, MAX_MOVES, movePoints, multiplier, START_LIVES } from '../lib/scoring';
import { loadLeaks, recordFail, recordSuccess, saveLeaks } from '../lib/leaks';
import { saveRun } from '../lib/runs';
import { sanToMove, sideToMove, uciOf, uciToSan } from '../lib/chessUtils';
import { play } from '../lib/sound';
import { coach } from '../lib/coach';
import type { Leak, Repertoire, RunRecord, Side } from '../lib/types';

export type Phase = 'idle' | 'opponent' | 'mine' | 'checking' | 'feedback' | 'over' | 'done';
export type Verdict = 'pending' | 'book' | 'engine' | 'inacc' | 'miss' | 'free' | 'opp';

export interface PlyEntry {
  san: string;
  verdict: Verdict;
  /** For missed moves: what you should have played instead. */
  better?: string;
}

export interface Feedback {
  id: number;
  kind: 'good' | 'bad' | 'info';
  title: string;
  detail?: string;
  /** Points earned, shown as a stamp. */
  points?: number;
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
  source: HumanSource | 'engine' | 'stockfish' | 'book' | null;
  /** Where the opponent's last move came from, e.g. "12,431 games · e.g. Carlsen - Anand, 2014". */
  sourceInfo: string | null;
  /** Arrow for the move you should have played (shown until the opponent replies). */
  hint: { from: string; to: string } | null;
  /** After the scored run: keep playing the game out, unscored. */
  freeplay: boolean;
  freeResult: string | null;
  inBook: boolean;
  feedback: Feedback | null;
  misses: RunMiss[];
  pulse: number;
  result: (RunRecord & { endReason: 'depth' | 'lives' | 'gameover' | 'quit' }) | null;
}

export interface RunConfig {
  rep: Repertoire;
  side: Side;
  pool: OpponentPool;
  /** Stockfish strength when pool is 'engine' (800 to 3800). */
  engineElo: number;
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
    sourceInfo: null,
    hint: null,
    freeplay: false,
    freeResult: null,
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
  const theoryFor = useRef<{ fen: string; p: Promise<string[]> } | null>(null);
  const feedbackId = useRef(0);
  const ended = useRef(false);

  const patch = useCallback((p: Partial<RunState> | ((s: RunState) => Partial<RunState>)) => {
    const cur = stateRef.current;
    const next = { ...cur, ...(typeof p === 'function' ? p(cur) : p) };
    stateRef.current = next;
    setState(next);
  }, []);

  const say = useCallback(
    (kind: Feedback['kind'], title: string, detail?: string, points?: number) => {
      feedbackId.current++;
      patch({ feedback: { id: feedbackId.current, kind, title, detail, points } });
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
        rating: poolLabel(c.pool, c.bracket, c.engineElo),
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
      // Catalog openings: past the named line, master theory decides whether you're still in book.
      const rep = cfg.current?.rep;
      if (rep?.auto && bookMoves(index.current, fen).length === 0) {
        theoryFor.current = { fen, p: getTheory(fen) };
        void theoryFor.current.p.then((t) => {
          if (id === runId.current && game.current.fen() === fen) patch({ inBook: t.length > 0 });
        });
      }
      void p.then((a) => {
        if (id !== runId.current || game.current.fen() !== fen) return;
        const e = whitePov(a);
        if (e.cp !== null) patch({ evalCp: e.cp, evalMate: e.mate });
      });
    },
    [patch],
  );

  const isGameOver = () => game.current.isGameOver();

  /** The game itself ended (mate, stalemate, draw). */
  const boardOver = useCallback(() => {
    if (!stateRef.current.freeplay) return finish('gameover');
    const g = game.current;
    const mySide = cfg.current?.side ?? 'white';
    const text = g.isCheckmate()
      ? sideToMove(g.fen()) === mySide
        ? 'Checkmate. The opponent wins this one.'
        : 'Checkmate! You beat the opponent.'
      : g.isStalemate()
        ? 'Stalemate: draw.'
        : g.isThreefoldRepetition()
          ? 'Draw by repetition.'
          : g.isInsufficientMaterial()
            ? 'Draw: insufficient material.'
            : 'Draw.';
    play('over');
    patch({ phase: 'done', freeResult: text, hint: null });
  }, [finish, patch]);

  const opponentTurn = useCallback(
    async (id: number) => {
      const c = cfg.current;
      if (!c) return;
      patch({ phase: 'opponent' });
      const fen = game.current.fen();
      const path = sanPath();
      const book = bookMoves(index.current, fen).map((e) => e.san);
      let pick: string | null = null;
      let source: RunState['source'] = null;
      let human: Awaited<ReturnType<typeof getHumanMoves>> = { moves: null, source: 'none' };

      if (c.pool === 'engine') {
        // Stockfish at the chosen strength plays its own move, book or not.
        const { strength, depth } = strengthFor(c.engineElo);
        const [a] = await Promise.all([getEngine().analyze(fen, depth, 1, strength), sleep(250)]);
        if (id !== runId.current) return;
        pick = a?.best ? uciToSan(fen, a.best) : null;
        source = 'stockfish';
      } else {
        [human] = await Promise.all([getHumanMoves(fen, c.pool, c.bracket), sleep(380)]);
        if (id !== runId.current) return;
        const myLeaks = leaks.current.filter((l) => l.openingId === c.rep.id && l.side === c.side);
        const cands = buildCandidates(human.moves, book, myLeaks, path);
        pick = weightedSample(cands)?.san ?? null;
        source = pick ? (book.length && human.source === 'none' ? 'book' : human.source) : null;
      }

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
        boardOver();
        return;
      }
      const m = game.current.move(pick);
      const sourceInfo =
        source !== 'engine' && human.games
          ? `${human.games.toLocaleString('en-US')} ${c.pool === 'masters' ? 'master ' : ''}games reached this${human.topGame ? `, like ${human.topGame}` : ''}`
          : null;
      play('move');
      // Catalog openings keep the previous status until master theory for the new position arrives.
      const inBook = bookMoves(index.current, game.current.fen()).length > 0 || (c.rep.auto ? stateRef.current.inBook : false);
      patch((s) => ({
        fen: game.current.fen(),
        lastMove: { from: m.from, to: m.to },
        plies: [...s.plies, { san: m.san, verdict: 'opp' }],
        source,
        sourceInfo,
        inBook,
        hint: null,
      }));
      if (isGameOver()) {
        boardOver();
        return;
      }
      prepareMyTurn(id);
    },
    [boardOver, patch, prepareMyTurn],
  );

  const afterMyMove = useCallback(
    (id: number, movesDone: number, livesLeft: number) => {
      if (id !== runId.current) return;
      if (livesLeft <= 0) return finish('lives');
      if (movesDone >= MAX_MOVES) return finish('depth');
      if (isGameOver()) return boardOver();
      void opponentTurn(id);
    },
    [boardOver, finish, opponentTurn],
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
    const ph = stateRef.current.phase;
    if (ph === 'idle' || ph === 'over' || ph === 'done') return;
    runId.current++;
    if (stateRef.current.freeplay) {
      patch({ phase: 'done', freeResult: 'Game stopped.', hint: null });
      return;
    }
    finish('quit');
  }, [finish, patch]);

  /** After the scored run: continue the same game, unscored, to try to beat the opponent. */
  const playOn = useCallback(() => {
    const c = cfg.current;
    if (!c || stateRef.current.phase !== 'over' || game.current.isGameOver()) return;
    runId.current++;
    const id = runId.current;
    patch({ freeplay: true, freeResult: null, hint: null, feedback: null });
    if (sideToMove(game.current.fen()) === c.side) prepareMyTurn(id);
    else void opponentTurn(id);
  }, [opponentTurn, patch, prepareMyTurn]);

  const reset = useCallback(() => {
    runId.current++;
    cfg.current = null;
    stateRef.current = initial();
    setState(stateRef.current);
  }, []);

  /** ok: the move stands (an inaccuracy carries `better`). Not ok: `cost` hearts are lost. */
  type Judged =
    | { ok: true; how: 'book' | 'engine'; note?: string; line?: string; better?: string }
    | { ok: false; correct: string; reason: 'book' | 'engine'; title: string; detail: string; cost: number };

  /** Stockfish verdict for a move: ok, or the better move and how much was lost. Null if the run moved on. */
  const judge = useCallback(
    async (id: number, fenBefore: string, fenAfter: string, m: Move): Promise<Judged | null> => {
      const before = await (prefetch.current ?? getEngine().analyze(fenBefore, 12));
      if (id !== runId.current) return null;
      const best = before?.best ?? null;
      const bestLine = before?.lines[0];
      if (!before || !best || !bestLine) return { ok: true, how: 'engine', note: coach.engineUnknown() };
      if (best === uciOf(m)) return { ok: true, how: 'engine', note: coach.engineTop() };
      const after = await getEngine().analyze(fenAfter, 12);
      if (id !== runId.current) return null;
      const afterTop = after?.lines[0];
      const mine = game.current.isCheckmate() ? 30000 : afterTop ? -afterTop.cp : bestLine.cp;
      const loss = centipawnLoss(bestLine.cp, mine);
      const e = whitePov(after);
      if (e.cp !== null) patch({ evalCp: e.cp, evalMate: e.mate });
      // Judge like a person would: by how much your winning chances dropped, not raw pawns.
      const grade = gradeMove(bestLine.cp, mine);
      const bestSan = uciToSan(fenBefore, best) ?? best;
      if (grade === 'good') return { ok: true, how: 'engine', note: loss > 30 ? coach.enginePlayable(fmtPawns(loss)) : coach.engineSolid() };
      if (grade === 'inaccuracy') return { ok: true, how: 'engine', note: coach.inaccuracy(bestSan), better: bestSan };
      const blunder = grade === 'blunder';
      return {
        ok: false,
        correct: bestSan,
        reason: 'engine',
        cost: HEART_COST[grade],
        title: blunder ? coach.blunder(bestSan) : coach.mistake(bestSan),
        detail: loss >= 20000 ? coach.mateDetail(m.san) : blunder ? coach.blunderDetail(m.san, fmtPawns(loss)) : coach.mistakeDetail(m.san, fmtPawns(loss)),
      };
    },
    [patch],
  );

  /** Free play: no lives or points, but Stockfish still points out better moves. */
  const freeMove = useCallback(
    async (id: number, fenBefore: string, fenAfter: string, m: Move) => {
      const j = await judge(id, fenBefore, fenAfter, m);
      if (!j || id !== runId.current) return;
      const better = j.ok ? j.better : j.correct;
      const hintMove = better ? sanToMove(fenBefore, better) : null;
      const verdict: Verdict = j.ok ? (j.better ? 'inacc' : 'free') : 'miss';
      patch((s) => ({
        plies: s.plies.map((p, i) => (i === s.plies.length - 1 ? { ...p, verdict, better } : p)),
        hint: hintMove ? { from: hintMove.from, to: hintMove.to } : null,
      }));
      if (j.ok) {
        say(j.better ? 'info' : 'good', j.better ? (j.note ?? coach.freeGood()) : coach.freeGood(), j.better ? coach.inaccuracyDetail() : j.note);
      } else {
        play('bad');
        say('bad', j.title, j.detail);
        await sleep(900);
        if (id !== runId.current) return;
      }
      if (isGameOver()) return boardOver();
      void opponentTurn(id);
    },
    [boardOver, judge, opponentTurn, patch, say],
  );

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
      patch((s) => ({ phase: 'checking', fen: fenAfter, hint: null, lastMove: { from: m.from, to: m.to }, plies: [...s.plies, { san: m.san, verdict: 'pending' }] }));

      if (stateRef.current.freeplay) {
        void freeMove(id, fenBefore, fenAfter, m);
        return true;
      }

      void (async () => {
        const match = matchMove(index.current, fenBefore, m.san);
        let verdict: Judged;

        if (match.kind === 'book') {
          verdict = { ok: true, how: 'book', note: coach.book(), line: match.entry.lines[0] };
        } else if (match.kind === 'deviation') {
          // Off your line: half a heart if the move is still sound, more if it's also a real mistake.
          const exp = match.expected[0]!;
          const others = match.expected.slice(1).map((e) => e.san);
          const j = await judge(id, fenBefore, fenAfter, m);
          if (!j) return;
          verdict = {
            ok: false,
            correct: exp.san,
            reason: 'book',
            title: coach.offLine(m.san, exp.san),
            detail: j.ok ? `${coach.offLineDetail(exp.lines[0] ?? 'your line', others)} ${coach.soundDeviation()}` : j.detail,
            cost: j.ok ? BOOK_LEAVE_COST : Math.max(BOOK_LEAVE_COST, j.cost),
          };
        } else {
          // Catalog opening past its named line: the master main line is your book.
          const theory = c.rep.auto
            ? await (theoryFor.current?.fen === fenBefore ? theoryFor.current.p : getTheory(fenBefore))
            : [];
          if (id !== runId.current) return;
          if (theory.includes(m.san)) {
            verdict = { ok: true, how: 'book', note: coach.theory(), line: 'master games' };
          } else if (theory.length > 0) {
            const j = await judge(id, fenBefore, fenAfter, m);
            if (!j) return;
            verdict = {
              ok: false,
              correct: theory[0]!,
              reason: 'book',
              title: coach.offTheory(m.san, theory[0]!),
              detail: j.ok ? `${coach.offTheoryDetail(theory.slice(1))} ${coach.soundDeviation()}` : j.detail,
              cost: j.ok ? BOOK_LEAVE_COST : Math.max(BOOK_LEAVE_COST, j.cost),
            };
          } else {
            const j = await judge(id, fenBefore, fenAfter, m);
            if (!j) return;
            verdict = j;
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
          const better = verdict.better;
          const next = {
            streak,
            bestStreak: Math.max(s.bestStreak, streak),
            points: s.points + pts,
            correct: s.correct + 1,
            myMoves: movesDone,
            pulse: s.pulse + 1,
            plies: s.plies.map((p, i) => (i === s.plies.length - 1 ? { ...p, verdict: better ? ('inacc' as const) : how, better } : p)),
            hint: null as RunState['hint'],
          };
          if (better) {
            const hm = sanToMove(fenBefore, better);
            next.hint = hm ? { from: hm.from, to: hm.to } : null;
          }
          patch(next);
          if (better) say('info', verdict.note ?? coach.engineSolid(), coach.inaccuracyDetail(), pts);
          else say('good', verdict.note ?? coach.engineSolid(), comboUp ? coach.comboUp(multiplier(streak)) : how === 'book' ? (verdict.line === 'master games' ? 'Theory from master games.' : `From your ${verdict.line ?? 'repertoire'} line.`) : 'Stockfish checked it.', pts);
          afterMyMove(id, movesDone, s.lives);
          return;
        }

        // ---- Mistake ----
        const s = stateRef.current;
        const lives = Math.max(0, Math.round((s.lives - verdict.cost) * 2) / 2);
        const movesDone = s.myMoves + 1;
        leaks.current = recordFail(leaks.current, { fen: fenBefore, path, openingId: c.rep.id, side: c.side, myMove: m.san, correctMove: verdict.correct, reason: verdict.reason });
        saveLeaks(leaks.current);
        play('bad');
        const miss: RunMiss = { path, fen: fenBefore, myMove: m.san, correctMove: verdict.correct, reason: verdict.reason, text: verdict.detail };
        const hintMove = sanToMove(fenBefore, verdict.correct);
        const better = verdict.correct;
        patch((st) => ({
          phase: 'feedback',
          lives,
          streak: 0,
          mistakes: st.mistakes + 1,
          myMoves: movesDone,
          misses: [...st.misses, miss],
          hint: hintMove ? { from: hintMove.from, to: hintMove.to } : null,
          plies: st.plies.map((p, i) => (i === st.plies.length - 1 ? { ...p, verdict: 'miss', better } : p)),
        }));
        say('bad', verdict.title, verdict.detail);

        // Your move stays on the board: pause so the better move (arrow) sinks in, then play on from your position.
        await sleep(1100);
        if (id !== runId.current) return;
        afterMyMove(id, movesDone, lives);
      })();
      return true;
    },
    [afterMyMove, freeMove, judge, patch, say],
  );

  useEffect(() => () => {
    runId.current++;
  }, []);

  return { state, start, tryMove, quit, reset, playOn, game };
}
