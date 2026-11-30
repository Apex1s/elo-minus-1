import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Setup } from './screens/Setup';
import { Game } from './screens/Game';
import { Leaks } from './screens/Leaks';
import { RepertoireEditor } from './screens/RepertoireEditor';
import { useRun } from './hooks/useRun';
import { loadSettings, saveSettings, type Settings } from './lib/settings';
import { loadRepertoires, saveRepertoires } from './lib/repertoire';
import { RATING_BRACKETS, poolLabel } from './lib/explorer';
import { setSoundEnabled } from './lib/sound';
import { getEngine } from './lib/engine';
import type { Repertoire } from './lib/types';

const Stats = lazy(() => import('./screens/Stats').then((m) => ({ default: m.Stats })));

type Tab = 'play' | 'leaks' | 'stats' | 'repertoire';

const TABS: { id: Tab; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'leaks', label: 'Your leaks' },
  { id: 'stats', label: 'Record' },
  { id: 'repertoire', label: 'Repertoire' },
];

export function App() {
  const [tab, setTab] = useState<Tab>('play');
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [reps, setReps] = useState<Repertoire[]>(loadRepertoires);
  const run = useRun();

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => setSoundEnabled(settings.sound), [settings.sound]);
  useEffect(() => {
    // Warm the engine up while the player picks an opening.
    void getEngine().whenReady();
  }, []);

  const updateReps = (next: Repertoire[]) => {
    setReps(next);
    saveRepertoires(next);
  };

  const rep = useMemo(() => reps.find((r) => r.id === settings.openingId) ?? reps[0], [reps, settings.openingId]);
  const bracket = RATING_BRACKETS.find((b) => b.id === settings.bracketId) ?? RATING_BRACKETS[1]!;
  const inRun = run.state.phase !== 'idle';

  const startRun = () => {
    if (!rep) return;
    setTab('play');
    run.start({ rep, side: settings.side, pool: settings.pool, engineElo: settings.engineElo, bracket });
  };

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setTab('play')} aria-label="elo -1 home">
          <span className="brand-mark" aria-hidden>
            ♞
          </span>
          <span className="brand-name">
            elo <em>-1</em>
          </span>
        </button>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
              {t.id === 'play' && inRun && run.state.phase !== 'over' && <i className="live-dot" />}
            </button>
          ))}
        </nav>
        <button
          className={`sound ${settings.sound ? 'on' : ''}`}
          onClick={() => setSettings((s) => ({ ...s, sound: !s.sound }))}
          aria-pressed={settings.sound}
          title={settings.sound ? 'Sound on' : 'Sound off'}
        >
          Sound {settings.sound ? 'on' : 'off'}
        </button>
      </header>

      <main className="main">
        {tab === 'play' &&
          (inRun && rep ? (
            <Game
              run={run}
              rep={rep}
              side={settings.side}
              bracketLabel={poolLabel(settings.pool, bracket, settings.engineElo)}
              showHints={settings.hints}
              onToggleHints={() => setSettings((s) => ({ ...s, hints: !s.hints }))}
              onAgain={startRun}
              onMenu={run.reset}
              onLeaks={() => setTab('leaks')}
            />
          ) : (
            <Setup
              reps={reps}
              settings={settings}
              onChange={setSettings}
              onStart={startRun}
              onPickOpening={(r) => {
                if (!reps.some((x) => x.id === r.id)) updateReps([...reps, r]);
                setSettings((s) => ({ ...s, openingId: r.id }));
              }}
              onRemoveOpening={(id) => {
                updateReps(reps.filter((x) => x.id !== id));
                if (settings.openingId === id) setSettings((s) => ({ ...s, openingId: reps.find((x) => !x.auto)?.id ?? 'italian' }));
              }}
            />
          ))}
        {tab === 'leaks' && <Leaks reps={reps} />}
        {tab === 'stats' && (
          <Suspense fallback={<p className="muted">Loading your record...</p>}>
            <Stats reps={reps} />
          </Suspense>
        )}
        {tab === 'repertoire' && <RepertoireEditor reps={reps} onChange={updateReps} />}
      </main>
    </div>
  );
}
