import { useEffect, useState } from 'react';
import { Board, type BoardArrow } from '../components/Board';
import { Combo, Depth, EvalBar, WinBadge, WinChart } from '../components/Hud';
import { MoveList } from '../components/MoveList';
import type { useRun } from '../hooks/useRun';
import { toPgn } from '../lib/pgn';
import { coach } from '../lib/coach';
import { DEPTH_BONUS, streakBonus } from '../lib/scoring';
import type { Repertoire, Side } from '../lib/types';

interface Props {
  run: ReturnType<typeof useRun>;
  rep: Repertoire;
  side: Side;
  bracketLabel: string;
  showHints: boolean;
  onToggleHints: () => void;
  onAgain: () => void;
  onMenu: () => void;
  onLeaks: () => void;
}

const SOURCE_LABEL: Record<string, string> = {
  lichess: 'playing like Lichess club players',
  masters: 'playing like the grandmasters',
  cache: 'playing from saved game data',
  offline: 'playing from the built-in book',
  book: 'playing a line from your repertoire',
  engine: 'out of known games, Stockfish is moving',
  stockfish: 'playing its own moves',
  none: '',
};

const HINT_COLOR = 'rgba(214, 168, 64, 0.55)';
const BETTER_COLOR = 'rgba(84, 120, 52, 0.92)';

export function Game({ run, rep, side, bracketLabel, showHints, onToggleHints, onAgain, onMenu, onLeaks }: Props) {
  const { state: s, tryMove } = run;
  const [flash, setFlash] = useState<'good' | 'bad' | null>(null);

  useEffect(() => {
    if (!s.feedback || s.feedback.kind === 'info') return;
    setFlash(s.feedback.kind);
    const t = setTimeout(() => setFlash(null), 650);
    return () => clearTimeout(t);
  }, [s.feedback]);

  const thinking = s.phase === 'opponent';
  const yourTurn = s.phase === 'mine';
  const oppName =
    bracketLabel === 'Grandmasters' ? 'Grandmaster' : bracketLabel.startsWith('Stockfish') ? bracketLabel : `Club player, ${bracketLabel}`;
  const yourLine =
    s.phase === 'done'
      ? s.freeResult ?? 'Game over'
      : s.phase === 'checking'
        ? 'Checking your move...'
        : s.phase === 'feedback'
          ? 'Look at the green arrow, then play on'
          : yourTurn
            ? s.freeplay
              ? 'Your move. Try to win this.'
              : s.inBook
                ? 'Your move. You know this one.'
                : 'Your move. You are on your own now.'
            : s.phase === 'over'
              ? 'Game paused'
              : 'Waiting for your opponent';

  const arrows: BoardArrow[] = [];
  if (yourTurn && showHints && s.suggestion) arrows.push({ from: s.suggestion.from, to: s.suggestion.to, color: HINT_COLOR });
  if (s.hint) arrows.push({ from: s.hint.from, to: s.hint.to, color: BETTER_COLOR });
  const theirs = s.myWin === null ? null : 100 - s.myWin;

  return (
    <div className="game">
      <div className="table">
        <div className={`plate plate-opp ${thinking ? 'thinking' : ''}`}>
          <span className="plate-piece">{side === 'white' ? '♚' : '♔'}</span>
          <div className="plate-who">
            <b>{oppName}</b>
            <span>{thinking ? 'thinking...' : s.oppNote ?? (s.source ? SOURCE_LABEL[s.source] : 'waiting for you')}</span>
            {s.sourceInfo && <span className="plate-info">{s.sourceInfo}</span>}
          </div>
          <WinBadge pct={theirs} label="their chances" />
        </div>

        <div className="arena">
          <EvalBar cp={s.evalCp} mate={s.evalMate} orientation={side} />
          <div className={`frame ${flash ? `flash-${flash}` : ''} ${yourTurn ? 'my-turn' : ''}`}>
            <div className="board-wrap">
              <Board id="main" fen={s.fen} orientation={side} interactive={yourTurn} onMove={tryMove} lastMove={s.lastMove} arrows={arrows} />
              {s.phase === 'over' && s.result && !s.freeplay && <Summary run={run} side={side} onAgain={onAgain} onMenu={onMenu} onLeaks={onLeaks} />}
            </div>
          </div>
        </div>

        <div className={`plate plate-you ${yourTurn ? 'active' : ''}`}>
          <span className="plate-piece">{side === 'white' ? '♔' : '♚'}</span>
          <div className="plate-who">
            <b>You, {side}</b>
            <span>{yourLine}</span>
          </div>
          <div className="score" key={`s${s.pulse}`}>
            <b>{s.points}</b>
            <span>points</span>
          </div>
          <Combo streak={s.streak} pulse={s.pulse} />
          <WinBadge pct={s.myWin} label="your chances" />
        </div>
      </div>

      <aside className="rail">
        <div className="rail-head">
          <div>
            <h3>{rep.name}</h3>
            <span className="muted">{s.freeplay ? 'Playing it out, no score' : s.inBook ? 'Still in your book' : 'Out of book'}</span>
          </div>
          <Depth moves={s.myMoves} side={side} />
        </div>

        <div className={`hintbar ${showHints ? 'on' : ''}`}>
          <span className="hintbar-text">
            {!showHints
              ? 'Hints are off. Play from memory.'
              : yourTurn && s.suggestion
                ? (
                    <>
                      Hint: <b>{s.suggestion.san}</b>, {s.suggestion.why}
                    </>
                  )
                : yourTurn
                  ? 'Working out the best move...'
                  : 'A hint appears on each of your turns.'}
          </span>
          <button className="linkish" onClick={onToggleHints}>
            {showHints ? 'Hide hints' : 'Show hints'}
          </button>
        </div>

        <div className="note-slot" aria-live="polite">
          {s.feedback ? (
            <div className={`note note-${s.feedback.kind}`} key={s.feedback.id}>
              {s.feedback.points !== undefined && <span className="stamp">+{s.feedback.points}</span>}
              <p className="note-title">{s.feedback.title}</p>
              {s.feedback.detail && <p className="note-detail">{s.feedback.detail}</p>}
            </div>
          ) : (
            <div className="note note-info">
              <p className="note-title">
                {s.freeplay ? 'Playing it out. Go win it.' : side === 'white' ? 'You have White. Your move.' : 'You have Black. They move first.'}
              </p>
              <p className="note-detail">
                {s.freeplay
                  ? 'No score from here. Hints and winning chances keep going until the game ends.'
                  : 'Every move shows how it changed the winning chances, yours and theirs.'}
              </p>
            </div>
          )}
        </div>

        <WinChart history={s.winHistory} side={side} />
        <MoveList plies={s.plies} />

        <div className="rail-actions">
          {s.phase === 'done' ? (
            <>
              <button className="btn primary" onClick={onAgain}>
                New game
              </button>
              <button className="btn ghost" onClick={onMenu}>
                Back
              </button>
            </>
          ) : (
            s.phase !== 'over' && (
              <button className="btn ghost" onClick={run.quit}>
                {s.freeplay ? 'Stop here' : 'End this run'}
              </button>
            )
          )}
        </div>
      </aside>
    </div>
  );
}

function Summary({ run, side, onAgain, onMenu, onLeaks }: Pick<Props, 'run' | 'side' | 'onAgain' | 'onMenu' | 'onLeaks'>) {
  const s = run.state;
  const r = s.result!;
  const acc = r.accuracy ?? 0;
  const fin = r.finalWin ?? 50;
  const canPlayOn = !run.game.current.isGameOver();
  return (
    <div className="report">
      <div className="report-card">
        <p className="report-kicker">{r.endReason === 'depth' ? 'Twelve moves played' : r.endReason === 'gameover' ? 'Game over on the board' : 'Run ended'}</p>
        <div className="report-score">{r.score}</div>
        <p className="report-math">
          {s.points} for your moves, {r.depth * DEPTH_BONUS} for reaching move {r.depth}, {streakBonus(r.bestStreak)} for your best streak
        </p>
        <p className="report-comment">{coach.verdict(acc, fin, r.endReason)}</p>
        <div className="report-stats">
          <span>
            <b>{acc}%</b> accuracy
          </span>
          <span>
            <b>{fin}%</b> your chances now
          </span>
          <span>
            <b>{r.bestStreak}</b> best streak
          </span>
        </div>
        <WinChart history={s.winHistory} side={side} />
        {s.misses.length > 0 && (
          <div className="report-slips">
            <p className="report-slips-title">Moves to look at again</p>
            {s.misses.map((m, i) => (
              <div key={i} className="slip">
                <span className="slip-where">after {toPgn(m.path.slice(-2), Math.max(0, m.path.length - 2)) || 'the start'}</span>
                <span className="slip-move">
                  <s>{m.myMove}</s> {m.correctMove}
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="report-actions">
          {canPlayOn && (
            <button className="btn primary" onClick={run.playOn} title="Keep playing this game, unscored">
              Play the game out
            </button>
          )}
          <button className={`btn ${canPlayOn ? '' : 'primary'}`} onClick={onAgain}>
            Try again
          </button>
          {s.misses.length > 0 && (
            <button className="btn ghost" onClick={onLeaks}>
              See my leaks
            </button>
          )}
          <button className="btn ghost" onClick={onMenu}>
            Back
          </button>
        </div>
      </div>
    </div>
  );
}
