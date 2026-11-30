import { useState } from 'react';
import { RATING_BRACKETS, getToken, liveAvailable, setToken } from '../lib/explorer';
import { ENGINE_LEVELS } from '../lib/engine';
import { OpeningSearch } from '../components/OpeningSearch';
import { loadRuns } from '../lib/runs';
import { loadLeaks } from '../lib/leaks';
import type { Settings } from '../lib/settings';
import type { Repertoire, Side } from '../lib/types';

interface Props {
  reps: Repertoire[];
  settings: Settings;
  onChange: (fn: (s: Settings) => Settings) => void;
  onStart: () => void;
  onPickOpening: (rep: Repertoire) => void;
  onRemoveOpening: (id: string) => void;
}

export function Setup({ reps, settings, onChange, onStart, onPickOpening, onRemoveOpening }: Props) {
  const [token, setTok] = useState(getToken());
  const [live, setLive] = useState(liveAvailable());
  const [showToken, setShowToken] = useState(false);
  const runs = loadRuns();
  const leaks = loadLeaks();
  const best = (id: string, side: Side) => Math.max(0, ...runs.filter((r) => r.openingId === id && r.side === side).map((r) => r.score));
  const leakCount = (id: string, side: Side) => leaks.filter((l) => l.openingId === id && l.side === side && l.weight > 0).length;
  const set = (p: Partial<Settings>) => onChange((s) => ({ ...s, ...p }));
  const chosen = reps.find((r) => r.id === settings.openingId);
  const lastRun = runs[0];

  return (
    <div className="setup">
      <section className="hero">
        <p className="hero-kicker">Opening practice, one game at a time</p>
        <h1>
          Can you get through the first <i>twelve moves</i>?
        </h1>
        <p className="hero-sub">
          Pick an opening you actually play. Your opponent answers the way real players do, and it remembers where you
          slipped last time. Every move shows how it moved the winning chances, for you and for them.
        </p>
        {lastRun && (
          <p className="hero-last">
            Last time: {lastRun.openingName} as {lastRun.side}, {lastRun.score} points, reached move {lastRun.depth}.
          </p>
        )}
      </section>

      <section className="step">
        <h2>
          <span className="step-n">1</span> Which side?
        </h2>
        <div className="side-pick">
          {(['white', 'black'] as const).map((s) => (
            <button key={s} className={`side ${s} ${settings.side === s ? 'on' : ''}`} onClick={() => set({ side: s })}>
              <span className="side-piece">{s === 'white' ? '♔' : '♚'}</span>
              <span>{s === 'white' ? 'White' : 'Black'}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="step">
        <h2>
          <span className="step-n">2</span> Which opening?
        </h2>
        <div className="openings">
          {reps.filter((r) => !r.auto).map((r, i) => {
            const b = best(r.id, settings.side);
            const lk = leakCount(r.id, settings.side);
            return (
              <button
                key={r.id}
                className={`card ${settings.openingId === r.id ? 'on' : ''}`}
                style={{ ['--tilt' as string]: `${[-0.6, 0.4, -0.2, 0.7, -0.5][i % 5]}deg` }}
                onClick={() => set({ openingId: r.id })}
              >
                <b className="card-title">{r.name}</b>
                <p className="card-blurb">{r.blurb ?? `${r.lines.length} lines`}</p>
                <div className="card-foot">
                  <span>{r.lines.length} lines</span>
                  {b > 0 && <span>best {b}</span>}
                  {lk > 0 && <span className="card-leaks">{lk} to fix</span>}
                </div>
                {r.side !== settings.side && <span className="card-note">you play against it</span>}
              </button>
            );
          })}
        </div>
        <OpeningSearch
          picked={reps.filter((r) => r.auto)}
          selectedId={settings.openingId}
          onPick={onPickOpening}
          onSelect={(id) => set({ openingId: id })}
          onRemove={onRemoveOpening}
        />
        {chosen?.auto ? (
          <p className="hint">
            {chosen.name} ({chosen.eco}) sets the moves up to move{' '}
            {Math.ceil((chosen.lines[0]?.pgn.split(' ').filter((t) => !/^\d+\.$/.test(t)).length ?? 0) / 2)}. After that, your book is
            whatever the masters play most, all the way to move 12.
          </p>
        ) : chosen && chosen.side !== settings.side && (
          <p className="hint">
            You'll be on the other side of the {chosen.name}, answering with the {settings.side === 'white' ? 'White' : 'Black'} moves from
            these lines.
          </p>
        )}
      </section>

      <section className="step">
        <h2>
          <span className="step-n">3</span> Who are you playing?
        </h2>
        <div className="pool-pick">
          <button className={`pool ${settings.pool === 'masters' ? 'on' : ''}`} onClick={() => set({ pool: 'masters' })}>
            <b>Grandmasters</b>
            <span>Replies pulled from real over-the-board master games. Expect the main lines, played properly.</span>
          </button>
          <button className={`pool ${settings.pool === 'lichess' ? 'on' : ''}`} onClick={() => set({ pool: 'lichess' })}>
            <b>Club players</b>
            <span>Replies from Lichess blitz and rapid games at a rating you choose. More surprises, more traps.</span>
          </button>
          <button className={`pool ${settings.pool === 'engine' ? 'on' : ''}`} onClick={() => set({ pool: 'engine' })}>
            <b>Stockfish</b>
            <span>The engine itself, from 800 all the way to 3800. It plays its own move, so expect it to leave your book.</span>
          </button>
        </div>
        {settings.pool === 'engine' && (
          <div className="levels">
            {ENGINE_LEVELS.map((l) => (
              <button key={l.elo} className={`level ${settings.engineElo === l.elo ? 'on' : ''} ${l.elo >= 3800 ? 'max' : ''}`} onClick={() => set({ engineElo: l.elo })}>
                <b>{l.elo}</b>
                <span>{l.name}</span>
              </button>
            ))}
          </div>
        )}
        {settings.pool === 'lichess' && (
          <div className="chips">
            {RATING_BRACKETS.map((b) => (
              <button key={b.id} className={`chip ${settings.bracketId === b.id ? 'on' : ''}`} onClick={() => set({ bracketId: b.id })}>
                {b.label}
              </button>
            ))}
          </div>
        )}
        <p className="source-line">
          {settings.pool === 'engine' ? (
            settings.engineElo >= 3800
              ? 'No strength limit, and it thinks 2.5 seconds per move. Good luck.'
              : `Stockfish limited to roughly ${settings.engineElo} Elo. Ratings at this level are approximate.`
          ) : settings.pool === 'masters' ? (
            'Master games come live from the Lichess database. If it is unreachable, a small built-in book takes over.'
          ) : (
            <>
              {live
                ? 'Using live Lichess data with your token.'
                : 'Lichess needs a personal token for club-player data, so a built-in book is standing in for now.'}{' '}
              <button className="linkish" onClick={() => setShowToken((v) => !v)}>
                {showToken ? 'Hide' : live ? 'Change token' : 'Add a token'}
              </button>
            </>
          )}
        </p>
        {showToken && settings.pool === 'lichess' && (
          <div className="token-box">
            <p>
              Make one at lichess.org, under Preferences, then API access tokens. It needs no permissions. It stays in this browser only.
              You can also put <code>VITE_LICHESS_TOKEN</code> in <code>.env.local</code>.
            </p>
            <div className="token-row">
              <input
                type="password"
                placeholder="lip_..."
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
          Start the game
        </button>
        <span className="start-note">
          {settings.side === 'white' ? 'White' : 'Black'}, {chosen?.name}, against {settings.pool === 'masters' ? 'grandmasters' : settings.pool === 'engine' ? `Stockfish ${settings.engineElo}` : 'club players'}
        </span>
      </div>
    </div>
  );
}
