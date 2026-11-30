import { useMemo, useState } from 'react';
import { Board } from '../components/Board';
import { loadLeaks, saveLeaks } from '../lib/leaks';
import { sanToMove } from '../lib/chessUtils';
import { toPgn } from '../lib/pgn';
import type { Leak, Repertoire } from '../lib/types';

export function Leaks({ reps }: { reps: Repertoire[] }) {
  const [leaks, setLeaks] = useState<Leak[]>(loadLeaks);
  const [filter, setFilter] = useState<string>('all');
  const nameOf = (id: string) => reps.find((r) => r.id === id)?.name ?? id;

  const shown = useMemo(
    () =>
      leaks
        .filter((l) => filter === 'all' || l.openingId === filter)
        .sort((a, b) => b.weight - a.weight || b.fails - a.fails || b.lastSeen - a.lastSeen),
    [leaks, filter],
  );
  const openings = [...new Set(leaks.map((l) => l.openingId))];

  const forget = (l: Leak) => {
    const next = leaks.filter((x) => x !== l);
    setLeaks(next);
    saveLeaks(next);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Your leaks</h2>
          <p className="muted">
            Every position where you slipped. Your opponent will steer you back into the ones you keep missing. Get one right and it calms down.
          </p>
        </div>
        {leaks.length > 0 && (
          <button
            className="btn ghost"
            onClick={() => {
              if (window.confirm('Wipe all your leaks? Your opponent will stop aiming for them.')) {
                setLeaks([]);
                saveLeaks([]);
              }
            }}
          >
            Wipe the slate
          </button>
        )}
      </div>

      {openings.length > 1 && (
        <div className="chips">
          <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>
            All
          </button>
          {openings.map((o) => (
            <button key={o} className={`chip ${filter === o ? 'on' : ''}`} onClick={() => setFilter(o)}>
              {nameOf(o)}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">♘</div>
          <p>Nothing here yet. Play a game, and any slip you make gets written down here.</p>
        </div>
      ) : (
        <div className="leak-grid">
          {shown.map((l) => {
            const mine = sanToMove(l.fen, l.myMove);
            const right = sanToMove(l.fen, l.correctMove);
            const heat = Math.min(1, l.weight / 3);
            return (
              <article key={`${l.openingId}-${l.side}-${l.key}`} className="leak-card" style={{ ['--heat' as string]: heat }}>
                <div className="leak-board">
                  <Board
                    id={`leak-${l.key}-${l.side}`}
                    fen={l.fen}
                    orientation={l.side}
                    showNotation={false}
                    arrows={[
                      ...(mine ? [{ from: mine.from, to: mine.to, color: 'rgba(178,58,40,0.85)' }] : []),
                      ...(right ? [{ from: right.from, to: right.to, color: 'rgba(84,120,52,0.92)' }] : []),
                    ]}
                  />
                </div>
                <div className="leak-info">
                  <div className="leak-title">
                    <b>{nameOf(l.openingId)}</b>
                    <span className="muted small">playing {l.side}</span>
                  </div>
                  <p className="leak-path">{toPgn(l.path) || 'The very first move'}</p>
                  <p>
                    You played <s className="bad">{l.myMove}</s>, the move is <b className="good">{l.correctMove}</b>
                  </p>
                  <div className="leak-meta">
                    <span className={`tag ${l.reason === 'book' ? 'tag-book' : 'tag-off'}`}>{l.reason === 'book' ? 'left your line' : 'tactical slip'}</span>
                    <span className="muted small">
                      missed {l.fails === 1 ? 'once' : `${l.fails} times`}, {l.weight >= 1 ? 'still a problem' : l.weight > 0 ? 'getting better' : 'fixed'}
                    </span>
                    <button className="linkish" onClick={() => forget(l)}>
                      forget
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
