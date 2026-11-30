import { useEffect, useState } from 'react';
import { Board } from '../components/Board';
import { Combo, Depth, EvalBar, Hearts } from '../components/Hud';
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

export function Game({ run, rep, side, bracketLabel, onAgain, onMenu, onLeaks }: Props) {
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
          ? 'Look at the arrow, then play on'
          : yourTurn
            ? s.freeplay
              ? 'Your move. Try to win this.'
              : s.inBook
                ? 'Your move. You know this one.'
                : 'Your move. You are on your own now.'
            : s.phase === 'over'
              ? 'Game paused'
              : 'Waiting for your opponent';

  return (
    <div className="game">
      <div className="table">
        <div className={`plate plate-opp ${thinking ? 'thinking' : ''}`}>
          <span className="plate-piece">{side === 'white' ? '♚' : '♔'}</span>
          <div className="plate-who">
            <b>{oppName}</b>
            <span>{thinking ? 'thinking...' : s.source ? SOURCE_LABEL[s.source] : 'waiting for you'}</span>
          </div>
          {s.sourceInfo && <span className="plate-info">{s.sourceInfo}</span>}
        </div>

        <div className="arena">
          <EvalBar cp={s.evalCp} mate={s.evalMate} orientation={side} />
          <div className={`frame ${flash ? `flash-${flash}` : ''} ${yourTurn ? 'my-turn' : ''}`}>
            <div className="board-wrap">
              <Board
                id="main"
                fen={s.fen}
                orientation={side}
                interactive={yourTurn}
                onMove={tryMove}
                lastMove={s.lastMove}
                arrows={s.hint ? [{ from: s.hint.from, to: s.hint.to, color: 'rgba(84, 120, 52, 0.92)' }] : []}
              />
              {s.phase === 'over' && s.result && !s.freeplay && <Summary run={run} onAgain={onAgain} onMenu={onMenu} onLeaks={onLeaks} />}
            </div>
          </div>
        </div>

        <div className={`plate plate-you ${yourTurn ? 'active' : ''}`}>
          <Hearts lives={s.lives} />
          <div className="plate-who">
            <b>You, {side}</b>
            <span>{yourLine}</span>
          </div>
          <div className="score" key={`s${s.pulse}`}>
            <b>{s.points}</b>
            <span>points</span>
          </div>
          <Combo streak={s.streak} pulse={s.pulse} />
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

        <div className="note-slot" aria-live="polite">
          {s.feedback ? (
            <div className={`note note-${s.feedback.kind}`} key={s.feedback.id}>
              {s.feedback.points !== undefined && <span className="stamp">+{s.feedback.points}</span>}
              <p className="note-title">{s.feedback.title}</p>
              {s.feedback.detail && <p className="note-detail">{s.feedback.detail}</p>}
            </div>
          ) : (
            <div className="note note-info">
              <p className="note-title">{side === 'white' ? 'You have White. Your move.' : 'You have Black. They move first.'}</p>
              <p className="note-detail">Play what you'd play in a real game. I'll tell you when you leave your lines.</p>
            </div>
          )}
        </div>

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
                {s.freeplay ? 'Stop here' : 'Resign this run'}
              </button>
            )
          )}
        </div>
      </aside>
    </div>
  );
}

function Summary({ run, onAgain, onMenu, onLeaks }: Pick<Props, 'run' | 'onAgain' | 'onMenu' | 'onLeaks'>) {
  const s = run.state;
  const r = s.result!;
  const acc = r.depth ? Math.round((r.correct / r.depth) * 100) : 0;
  const canPlayOn = !run.game.current.isGameOver();
  return (
    <div className="report">
      <div className="report-card">
        <p className="report-kicker">{r.endReason === 'depth' ? 'Made it to move 12' : r.endReason === 'lives' ? 'Out of hearts' : 'Run over'}</p>
        <div className="report-score">{r.score}</div>
        <p className="report-math">
          {s.points} for moves, {r.depth * DEPTH_BONUS} for reaching move {r.depth}, {streakBonus(r.bestStreak)} for your best streak
        </p>
        <p className="report-comment">{coach.verdict(r.depth, r.mistakes, r.endReason)}</p>
        <div className="report-stats">
          <span>
            <b>{r.depth}</b> moves
          </span>
          <span>
            <b>{acc}%</b> accurate
          </span>
          <span>
            <b>{r.bestStreak}</b> best streak
          </span>
        </div>
        {s.misses.length > 0 && (
          <div className="report-slips">
            <p className="report-slips-title">Where it went wrong</p>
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
