import { useState } from 'react';
import { RATING_BRACKETS, getToken, liveAvailable, setToken } from '../lib/explorer';
import { loadRuns } from '../lib/runs';
import { loadLeaks } from '../lib/leaks';
import type { Settings } from '../lib/settings';
import type { Repertoire, Side } from '../lib/types';

interface Props {
  reps: Repertoire[];
  settings: Settings;
  onChange: (fn: (s: Settings) => Settings) => void;
  onStart: () => void;
}

export function Setup({ reps, settings, onChange, onStart }: Props) {
  const [token, setTok] = useState(getToken());
  const [live, setLive] = useState(liveAvailable());
  const [showToken, setShowToken] = useState(false);
  const runs = loadRuns();
  const leaks = loadLeaks();
  const best = (id: string, side: Side) => Math.max(0, ...runs.filter((r) => r.openingId === id && r.side === side).map((r) => r.score));
  const leakCount = (id: string, side: Side) => leaks.filter((l) => l.openingId === id && l.side === side && l.weight > 0).length;

  const set = (p: Partial<Settings>) => onChange((s) => ({ ...s, ...p }));

  return (
    <div className="setup">
      <section className="hero">
        <h1>
          Survive the <span>opening.</span>
        </h1>
        <p>
          Twelve moves. Three lives. Your opponent plays like real humans at your level — and leans into the lines you keep
          getting wrong.
        </p>
      </section>

      <section className="setup-block">
        <h2>Play as</h2>
        <div className="side-pick">
          {(['white', 'black'] as const).map((s) => (
            <button key={s} className={`side ${s} ${settings.side === s ? 'on' : ''}`} onClick={() => set({ side: s })}>
              <span className="side-king">{s === 'white' ? '♔' : '♚'}</span>
              <span>{s === 'white' ? 'White' : 'Black'}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="setup-block">
        <h2>Opening</h2>
        <div className="openings">
          {reps.map((r) => {
            const b = best(r.id, settings.side);
            const lk = leakCount(r.id, settings.side);
            return (
              <button key={r.id} className={`opening ${settings.openingId === r.id ? 'on' : ''}`} onClick={() => set({ openingId: r.id })}>
                <div className="opening-top">
                  <b>{r.name}</b>
                  {r.side !== settings.side && <span className="tag tag-dim">vs {r.name.split(' ')[0]}</span>}
                </div>
                <p>{r.blurb ?? `${r.lines.length} lines`}</p>
                <div className="opening-meta">
                  <span>{r.lines.length} lines</span>
                  {b > 0 && <span>best {b}</span>}
                  {lk > 0 && <span className="leak-pill">{lk} leaks</span>}
                </div>
              </button>
            );
          })}
        </div>
        {(() => {
          const r = reps.find((x) => x.id === settings.openingId);
          return r && r.side !== settings.side ? (
            <p className="hint">
              Playing the other side of {r.name}: you answer with the {settings.side === 'white' ? 'White' : 'Black'} moves of these lines.
            </p>
          ) : null;
        })()}
      </section>

      <section className="setup-block">
        <h2>Opponent</h2>
        <div className="pool-pick">
          <button className={`pool ${settings.pool === 'masters' ? 'on' : ''}`} onClick={() => set({ pool: 'masters' })}>
            <b>Grandmasters</b>
            <span>Replies sampled from over-the-board master games (2200+ FIDE), live from the Lichess masters database.</span>
          </button>
          <button className={`pool ${settings.pool === 'lichess' ? 'on' : ''}`} onClick={() => set({ pool: 'lichess' })}>
            <b>Club players</b>
            <span>Replies sampled from Lichess blitz &amp; rapid games at the rating you pick.</span>
          </button>
        </div>
        {settings.pool === 'lichess' && (
          <div className="chips">
            {RATING_BRACKETS.map((b) => (
              <button key={b.id} className={`chip ${settings.bracketId === b.id ? 'on' : ''}`} onClick={() => set({ bracketId: b.id })}>
                {b.label}
              </button>
            ))}
          </div>
        )}
        <div className="source-line">
          {settings.pool === 'masters' ? (
            <>
              <span className="dot ok" />
              Live master games database (cached locally, offline book if unreachable)
            </>
          ) : (
            <>
              <span className={`dot ${live ? 'ok' : 'off'}`} />
              {live ? 'Live Lichess explorer data (cached locally)' : 'Offline human book + Stockfish'}
              <button className="linkish" onClick={() => setShowToken((v) => !v)}>
                {showToken ? 'hide' : live ? 'token' : 'use live data'}
              </button>
            </>
          )}
        </div>
        {showToken && settings.pool === 'lichess' && (
          <div className="token-box">
            <p>
              The Lichess opening explorer needs a personal API token. Create one (no scopes needed) at lichess.org → Preferences →
              API access tokens, or set <code>VITE_LICHESS_TOKEN</code> in <code>.env.local</code>. Stored only in this browser.
            </p>
            <div className="token-row">
              <input
                type="password"
                placeholder="lip_…"
                value={token}
                onChange={(e) => setTok(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                className="btn"
                onClick={() => {
                  setToken(token);
                  setLive(liveAvailable());
                  setShowToken(false);
                }}
              >
                Save
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="start-wrap">
        <button className="btn-start" onClick={onStart}>
          Start run
          <small>
            {settings.side === 'white' ? 'White' : 'Black'} · {reps.find((r) => r.id === settings.openingId)?.name}
          </small>
        </button>
      </div>
    </div>
  );
}
