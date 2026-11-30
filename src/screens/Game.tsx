import { useEffect, useState } from 'react';
import { Board } from '../components/Board';
import { Combo, Depth, EvalBar, Hearts } from '../components/Hud';
import { MoveList } from '../components/MoveList';
import type { useRun } from '../hooks/useRun';
import { toPgn } from '../lib/pgn';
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
  lichess: 'Lichess players',
  masters: 'Grandmaster games',
  cache: 'Game database · cached',
  offline: 'Offline human book',
  book: 'Your repertoire',
  engine: 'Stockfish (no human data)',
  none: '—',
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

  const status =
    s.phase === 'done'
      ? s.freeResult ?? 'Game over'
      : s.freeplay && s.phase === 'mine'
        ? 'Free play: try to beat the opponent'
        : s.phase === 'opponent'
      ? 'Opponent is thinking…'
      : s.phase === 'checking'
        ? 'Judging your move…'
        : s.phase === 'mine'
          ? s.inBook
            ? 'Your move — stay in book'
            : 'Your move — off-book, engine is judging'
          : s.phase === 'feedback'
            ? 'Note the better move, then play on…'
            : '';

  return (
    <div className="game">
      <div className="hud">
        <Hearts lives={s.lives} />
        <Depth moves={s.myMoves} />
        <div className="score" key={`s${s.pulse}`}>
          <span>Score</span>
          <b>{s.points}</b>
        </div>
        <Combo streak={s.streak} pulse={s.pulse} />
      </div>

      <div className="arena">
        <EvalBar cp={s.evalCp} mate={s.evalMate} orientation={side} />
        <div className={`board-wrap ${flash ? `flash-${flash}` : ''} ${s.phase === 'mine' ? 'my-turn' : ''}`}>
          <Board
            id="main"
            fen={s.fen}
            orientation={side}
            interactive={s.phase === 'mine'}
            onMove={tryMove}
            lastMove={s.lastMove}
            arrows={s.hint ? [{ from: s.hint.from, to: s.hint.to, color: 'rgba(200,245,60,0.9)' }] : []}
          />
          {s.phase === 'over' && s.result && !s.freeplay && <Summary run={run} onAgain={onAgain} onMenu={onMenu} onLeaks={onLeaks} />}
        </div>
      </div>

      <div className="feedback-slot" aria-live="polite">
        {s.feedback ? (
          <div className={`feedback fb-${s.feedback.kind}`} key={s.feedback.id}>
            <b>{s.feedback.title}</b>
            {s.feedback.detail && <span>{s.feedback.detail}</span>}
          </div>
        ) : (
          <div className="feedback fb-info">
            <b>{side === 'white' ? 'You have White.' : 'You have Black.'}</b>
            <span>Play your repertoire. Off-book moves are checked by Stockfish.</span>
          </div>
        )}
      </div>

      <aside className="panel">
        <div className="panel-head">
          <div>
            <h3>{rep.name}</h3>
            <span className="muted">
              {side === 'white' ? 'White' : 'Black'} · {bracketLabel}
            </span>
          </div>
          {s.freeplay ? (
            <span className="tag tag-free">free play</span>
          ) : (
            <span className={`tag ${s.inBook ? 'tag-book' : 'tag-off'}`}>{s.inBook ? 'in book' : 'off book'}</span>
          )}
        </div>
        <div className="status">
          <span className={`status-dot ph-${s.phase}`} />
          {status || (s.phase === 'over' ? 'Run over' : '')}
        </div>
        <div className="muted small">
          Opponent: {s.source ? SOURCE_LABEL[s.source] : '—'}
          {s.sourceInfo && <div className="source-info">{s.sourceInfo}</div>}
        </div>
        <MoveList plies={s.plies} />
        {s.phase === 'done' ? (
          <div className="panel-actions">
            <button className="btn primary" onClick={onAgain}>
              New run
            </button>
            <button className="btn ghost" onClick={onMenu}>
              Menu
            </button>
          </div>
        ) : (
          s.phase !== 'over' && (
            <button className="btn ghost" onClick={run.quit}>
              {s.freeplay ? 'Stop game' : 'End run'}
            </button>
          )
        )}
      </aside>
    </div>
  );
}

function Summary({ run, onAgain, onMenu, onLeaks }: Pick<Props, 'run' | 'onAgain' | 'onMenu' | 'onLeaks'>) {
  const s = run.state;
  const r = s.result!;
  const acc = r.depth ? Math.round((r.correct / r.depth) * 100) : 0;
  const reason =
    r.endReason === 'depth' ? 'Survived all 12 moves!' : r.endReason === 'lives' ? 'Out of lives' : r.endReason === 'quit' ? 'Run ended' : 'Game over on the board';
  return (
    <div className="summary">
      <div className={`summary-badge ${r.endReason === 'depth' ? 'win' : ''}`}>{reason}</div>
      <div className="summary-score">{r.score}</div>
      <div className="summary-break">
        {s.points} moves + {r.depth * DEPTH_BONUS} depth + {streakBonus(r.bestStreak)} streak
      </div>
      <div className="summary-stats">
        <div>
          <b>{r.depth}</b>
          <span>depth</span>
        </div>
        <div>
          <b>{acc}%</b>
          <span>accuracy</span>
        </div>
        <div>
          <b>{r.bestStreak}</b>
          <span>best streak</span>
        </div>
      </div>
      {s.misses.length > 0 && (
        <div className="summary-leaks">
          <h4>Leaks this run</h4>
          {s.misses.map((m, i) => (
            <div key={i} className="mini-leak">
              <span className="muted">{toPgn(m.path).split(' ').slice(-3).join(' ') || 'Start'}</span>
              <span>
                <s>{m.myMove}</s> → <b>{m.correctMove}</b>
              </span>
              <span className={`tag ${m.reason === 'book' ? 'tag-book' : 'tag-off'}`}>{m.reason}</span>
            </div>
          ))}
        </div>
      )}
      <div className="summary-actions">
        {!run.game.current.isGameOver() && (
          <button className="btn primary" onClick={run.playOn} title="Keep playing this game, unscored, to try to beat the opponent">
            Play it out
          </button>
        )}
        <button className={`btn ${run.game.current.isGameOver() ? 'primary' : ''}`} onClick={onAgain}>
          Run it back
        </button>
        <button className="btn" onClick={onLeaks}>
          Leaks
        </button>
        <button className="btn ghost" onClick={onMenu}>
          Menu
        </button>
      </div>
    </div>
  );
}
