import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import { buildIndex, bookMoves, matchMove, type RepertoireIndex } from '../lib/repertoire';
import { buildCandidates, weightedSample } from '../lib/sampling';
import { getHumanMoves, getTheory, poolLabel, type HumanSource, type OpponentPool, type RatingBracket } from '../lib/explorer';
import { getEngine, strengthFor, type Analysis } from '../lib/engine';
import { finalScore, gradeMove, MAX_MOVES, moveAccuracy, movePoints, multiplier, winPct, type Grade } from '../lib/scoring';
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
  /** For your weaker moves: what you should have played instead. */
  better?: string;
  /** How this move changed the mover's winning chances, in percentage points. */
  delta?: number;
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

export interface Suggestion {
  from: string;
  to: string;
  san: string;
  /** Why this move: "your Giuoco Pianissimo line", "the master main line", "Stockfish's choice". */
  why: string;
}

export type EndReason = 'depth' | 'gameover' | 'quit';

export interface RunState {
  phase: Phase;
  fen: string;
  plies: PlyEntry[];
  streak: number;
  bestStreak: number;
  points: number;
  myMoves: number;
  correct: number;
  mistakes: number;
  /** Sum and count of your move accuracies (0 to 100). */
  accSum: number;
  accCount: number;
  /** Your winning chances right now (0 to 100); the opponent's are 100 minus this. */
  myWin: number | null;
  /** Your winning chances after each half-move; index 0 is the start position. */
  winHistory: number[];
  lastMove: { from: string; to: string } | null;
  /** White-POV eval in centipawns. */
  evalCp: number | null;
  evalMate: number | null;
  source: HumanSource | 'engine' | 'stockfish' | 'book' | null;
  /** Where the opponent's last move came from, e.g. "12,431 master games reached this". */
  sourceInfo: string | null;
  /** How the opponent's last move changed your chances, for the opponent nameplate. */
  oppNote: string | null;
  /** The move to play this turn, shown as a hint arrow. */
  suggestion: Suggestion | null;
  /** After a weaker move: arrow for what you should have played (shown until the opponent replies). */
  hint: { from: string; to: string } | null;
  /** After the scored run: keep playing the game out, unscored. */
  freeplay: boolean;
  freeResult: string | null;
  inBook: boolean;
  feedback: Feedback | null;
  misses: RunMiss[];
  pulse: number;
  result: (RunRecord & { endReason: EndReason }) | null;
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
    streak: 0,
    bestStreak: 0,
    points: 0,
    myMoves: 0,
    correct: 0,
    mistakes: 0,
    accSum: 0,
    accCount: 0,
    myWin: null,
    winHistory: [],
    lastMove: null,
    evalCp: null,
    evalMate: null,
    source: null,
    sourceInfo: null,
    oppNote: null,
    suggestion: null,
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

/** Winning chances for `me` in an analysed position (or a finished game). */
function myChances(a: Analysis | null, g: Chess, me: Side): number | null {
  if (g.isCheckmate()) return sideToMove(g.fen()) === me ? 0 : 100;
  if (g.isDraw() || g.isStalemate()) return 50;
  const top = a?.lines[0];
  if (!a || !top) return null;
  const cp = sideToMove(a.fen) === me ? top.cp : -top.cp;
  return winPct(cp);
}

/** Puts `value` at index `at`, filling any gap with the last known value (or 50%). */
function setAt(history: number[], at: number, value: number): number[] {
  const h = history.slice(0, at);
  while (h.length < at) h.push(h[h.length - 1] ?? 50);
  h.push(value);
  return h;
}

const avgAccuracy = (s: RunState) => (s.accCount ? s.accSum / s.accCount : 0);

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
    (endReason: EndReason) => {
      if (ended.current || !cfg.current) return;
      ended.current = true;
      const s = stateRef.current;
      const c = cfg.current;
      const rec: RunRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: Date.now(),
        openingId: c.rep.id,
        openingName: c.rep.name,
        side: c.side,
        rating: poolLabel(c.pool, c.bracket, c.engineElo),
        score: finalScore(s.points, s.myMoves, s.bestStreak),
        depth: s.myMoves,
        correct: s.correct,
        mistakes: s.mistakes,
        bestStreak: s.bestStreak,
        accuracy: Math.round(avgAccuracy(s)),
        finalWin: s.myWin !== null ? Math.round(s.myWin) : undefined,
      };
      if (s.myMoves > 0) saveRun(rec);
      play('over');
      patch({ phase: 'over', suggestion: null, result: { ...rec, endReason } });
    },
    [patch],
  );

  /** Your turn: evaluate, score the opponent's last move, and work out the hint. */
  const prepareMyTurn = useCallback(
    (id: number) => {
      const c = cfg.current;
      if (!c) return;
      const fen = game.current.fen();
      const p = getEngine().analyze(fen, 12);
      prefetch.current = p;
      patch({ phase: 'mine', fen, suggestion: null });

      const book = bookMoves(index.current, fen);
      let theory: Promise<string[]> | null = null;
      if (c.rep.auto && book.length === 0) {
        theory = getTheory(fen);
        theoryFor.current = { fen, p: theory };
        void theory.then((t) => {
          if (id === runId.current && game.current.fen() === fen) patch({ inBook: t.length > 0 });
        });
      }

      void p.then(async (a) => {
        if (id !== runId.current || game.current.fen() !== fen) return;
        const e = whitePov(a);
        const now = myChances(a, game.current, c.side);
        patch((s) => {
          const last = s.plies[s.plies.length - 1];
          const prev = s.myWin ?? 50;
          const oppChange = now !== null && last?.verdict === 'opp' ? prev - now : undefined;
          return {
            evalCp: e.cp ?? s.evalCp,
            evalMate: e.cp !== null ? e.mate : s.evalMate,
            myWin: now ?? s.myWin,
            winHistory: now === null ? s.winHistory : setAt(s.winHistory, s.plies.length, now),
            plies:
              oppChange !== undefined ? s.plies.map((pl, i) => (i === s.plies.length - 1 ? { ...pl, delta: oppChange } : pl)) : s.plies,
            oppNote: oppChange !== undefined && last ? coach.theirMove(last.san, -oppChange) : s.oppNote,
          };
        });

        // The move to play: your book first, then master theory, then Stockfish.
        let sug: { san: string; why: string } | null = null;
        if (book[0]) sug = { san: book[0].san, why: `your ${book[0].lines[0] ?? 'repertoire'} line` };
        else if (theory) {
          const t = await theory;
          if (t[0]) sug = { san: t[0], why: 'the master main line' };
        }
        if (!sug && a?.best) {
          const san = uciToSan(fen, a.best);
          if (san) sug = { san, why: "Stockfish's choice" };
        }
        if (id !== runId.current || game.current.fen() !== fen || !sug) return;
        const mv = sanToMove(fen, sug.san);
        if (mv && stateRef.current.phase === 'mine') patch({ suggestion: { from: mv.from, to: mv.to, san: sug.san, why: sug.why } });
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
    patch({ phase: 'done', freeResult: text, hint: null, suggestion: null });
  }, [finish, patch]);

  const opponentTurn = useCallback(
    async (id: number) => {
      const c = cfg.current;
      if (!c) return;
      patch({ phase: 'opponent', suggestion: null });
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
        const now = myChances(null, game.current, c.side);
        if (now !== null) patch((s) => ({ myWin: now, winHistory: setAt(s.winHistory, s.plies.length, now) }));
        boardOver();
        return;
      }
      prepareMyTurn(id);
    },
    [boardOver, patch, prepareMyTurn],
  );

  const afterMyMove = useCallback(
    (id: number) => {
      if (id !== runId.current) return;
      const s = stateRef.current;
      if (!s.freeplay && s.myMoves >= MAX_MOVES) return finish('depth');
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
      patch({ phase: 'done', freeResult: 'Game stopped.', hint: null, suggestion: null });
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
      const freeplay = stateRef.current.freeplay;
      // The right move for this position, worked out while you were thinking. It is only revealed after you move.
      const planned = stateRef.current.suggestion;
      play('move');
      patch((s) => ({
        phase: 'checking',
        fen: fenAfter,
        hint: null,
        suggestion: null,
        lastMove: { from: m.from, to: m.to },
        plies: [...s.plies, { san: m.san, verdict: 'pending' }],
      }));

      void (async () => {
        // 1. Is it your book (or master theory, for catalog openings)?
        const match = matchMove(index.current, fenBefore, m.san);
        let bookMove: string | null = null; // the book move you should have played, if you left the book
        let bookLine: string | null = null; // the line or source you followed, if you stayed in book
        if (match.kind === 'book') bookLine = match.entry.lines[0] ?? 'repertoire';
        else if (match.kind === 'deviation') bookMove = match.expected[0]!.san;
        else if (c.rep.auto) {
          const theory = await (theoryFor.current?.fen === fenBefore ? theoryFor.current.p : getTheory(fenBefore));
          if (id !== runId.current) return;
          if (theory.includes(m.san)) bookLine = 'master games';
          else if (theory[0]) bookMove = theory[0];
        }

        // 2. What did it do to your winning chances?
        const before = await (prefetch.current ?? getEngine().analyze(fenBefore, 12));
        if (id !== runId.current) return;
        const after = game.current.isGameOver() ? null : await getEngine().analyze(fenAfter, 12);
        if (id !== runId.current) return;
        const winBefore = myChances(before, new Chess(fenBefore), c.side) ?? stateRef.current.myWin ?? 50;
        const winAfter = myChances(after, game.current, c.side) ?? winBefore;
        const best = before?.best ?? null;
        const bestLine = before?.lines[0];
        const isBest = !!best && best === uciOf(m);
        let grade: Grade = 'good';
        if (bestLine && !isBest) {
          const afterTop = after?.lines[0];
          const mine = game.current.isCheckmate() ? 30000 : afterTop ? -afterTop.cp : bestLine.cp;
          grade = gradeMove(bestLine.cp, mine);
        }
        const bestSan = best ? (uciToSan(fenBefore, best) ?? best) : null;
        const accuracy = isBest ? 100 : moveAccuracy(winBefore, winAfter);
        const e = whitePov(after);

        // 3. Words, arrows and score.
        const leftBook = bookMove !== null;
        // The right move: your book if you left it, the move you played if it was book, else the planned/engine move.
        const right = leftBook ? bookMove! : bookLine ? m.san : (planned?.san ?? bestSan ?? m.san);
        const why = leftBook ? 'your line' : bookLine ? (bookLine === 'master games' ? 'the master main line' : `your ${bookLine} line`) : (planned?.why ?? "Stockfish's choice");
        const foundIt = right === m.san;
        const better = foundIt ? null : right;
        const chances = `${foundIt ? coach.foundIt(right, why) : coach.rightMove(right, why)} ${coach.chances(winBefore, winAfter)}`;
        let kind: Feedback['kind'];
        let title: string;
        if (leftBook) {
          kind = grade === 'mistake' || grade === 'blunder' ? 'bad' : 'info';
          title = bookLine === null && match.kind !== 'deviation' ? coach.offTheory(m.san, bookMove!) : coach.offLine(m.san, bookMove!);
        } else if (bookLine) {
          kind = 'good';
          title = bookLine === 'master games' ? coach.theory() : coach.book();
        } else if (grade === 'blunder') {
          kind = 'bad';
          title = coach.blunder(bestSan ?? '?');
        } else if (grade === 'mistake') {
          kind = 'bad';
          title = coach.mistake(bestSan ?? '?');
        } else if (grade === 'inaccuracy') {
          kind = 'info';
          title = coach.inaccuracy(bestSan ?? '?');
        } else {
          kind = 'good';
          title = isBest ? coach.engineTop() : coach.engineSolid();
        }
        const solid = !leftBook && (grade === 'good' || grade === 'inaccuracy');
        const verdict: Verdict = freeplay
          ? kind === 'bad' ? 'miss' : grade === 'inaccuracy' ? 'inacc' : 'free'
          : leftBook || kind === 'bad' ? 'miss' : grade === 'inaccuracy' ? 'inacc' : bookLine ? 'book' : 'engine';
        const hm = better ? sanToMove(fenBefore, better) : null;

        const s = stateRef.current;
        const streak = solid && accuracy >= 80 ? s.streak + 1 : 0;
        const pts = freeplay ? 0 : Math.round(movePoints(Math.max(1, streak)) * (accuracy / 100));
        const comboUp = streak > 0 && multiplier(streak) > multiplier(streak - 1);
        const movesDone = freeplay ? s.myMoves : s.myMoves + 1;

        if (!freeplay) {
          if (leftBook || grade === 'mistake' || grade === 'blunder') {
            leaks.current = recordFail(leaks.current, {
              fen: fenBefore,
              path,
              openingId: c.rep.id,
              side: c.side,
              myMove: m.san,
              correctMove: better ?? bestSan ?? m.san,
              reason: leftBook ? 'book' : 'engine',
            });
          } else {
            leaks.current = recordSuccess(leaks.current, fenBefore, c.rep.id, c.side);
          }
          saveLeaks(leaks.current);
        }

        play(kind === 'bad' ? 'bad' : comboUp ? 'combo' : 'good');
        patch((st) => ({
          phase: kind === 'bad' ? 'feedback' : st.phase,
          myWin: winAfter,
          winHistory: setAt(st.winHistory, st.plies.length, winAfter),
          evalCp: e.cp ?? st.evalCp,
          evalMate: e.cp !== null ? e.mate : st.evalMate,
          plies: st.plies.map((p, i) => (i === st.plies.length - 1 ? { ...p, verdict, better: better ?? undefined, delta: winAfter - winBefore } : p)),
          hint: hm ? { from: hm.from, to: hm.to } : null,
          streak: freeplay ? st.streak : streak,
          bestStreak: freeplay ? st.bestStreak : Math.max(st.bestStreak, streak),
          points: st.points + pts,
          myMoves: movesDone,
          correct: st.correct + (!freeplay && solid ? 1 : 0),
          mistakes: st.mistakes + (!freeplay && !solid ? 1 : 0),
          accSum: st.accSum + (freeplay ? 0 : accuracy),
          accCount: st.accCount + (freeplay ? 0 : 1),
          pulse: st.pulse + 1,
          misses:
            !freeplay && !solid
              ? [...st.misses, { path, fen: fenBefore, myMove: m.san, correctMove: better ?? m.san, reason: leftBook ? 'book' : 'engine', text: title }]
              : st.misses,
        }));
        say(kind, title, comboUp && kind === 'good' ? `${chances} ${coach.comboUp(multiplier(streak))}` : chances, freeplay ? undefined : pts);

        if (kind === 'bad') {
          // Your move stays on the board: pause so the better move (arrow) sinks in, then play on from your position.
          await sleep(1000);
          if (id !== runId.current) return;
        }
        afterMyMove(id);
      })();
      return true;
    },
    [afterMyMove, patch, say],
  );

  useEffect(() => () => {
    runId.current++;
  }, []);

  return { state, start, tryMove, quit, reset, playOn, game };
}
