import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { clearRuns, loadRuns } from '../lib/runs';
import { loadLeaks } from '../lib/leaks';
import { toPgn } from '../lib/pgn';
import type { Repertoire, RunRecord } from '../lib/types';

const AXIS = { stroke: '#8a93a8', fontSize: 11 };
const TOOLTIP = {
  contentStyle: { background: '#181c26', border: '1px solid #2a3042', borderRadius: 8, color: '#e8ebf2', fontSize: 12 },
  cursor: { fill: 'rgba(139,123,255,0.08)' },
};

export function Stats({ reps }: { reps: Repertoire[] }) {
  const [runs, setRuns] = useState<RunRecord[]>(loadRuns);
  const leaks = useMemo(loadLeaks, []);
  const nameOf = (id: string) => reps.find((r) => r.id === id)?.name ?? id;

  const totals = useMemo(() => {
    const moves = runs.reduce((s, r) => s + r.depth, 0);
    const correct = runs.reduce((s, r) => s + r.correct, 0);
    return {
      count: runs.length,
      best: Math.max(0, ...runs.map((r) => r.score)),
      avgDepth: runs.length ? moves / runs.length : 0,
      acc: moves ? Math.round((correct / moves) * 100) : 0,
      perfect: runs.filter((r) => r.depth >= 12 && r.mistakes === 0).length,
    };
  }, [runs]);

  const perOpening = useMemo(() => {
    const m = new Map<string, { name: string; moves: number; correct: number; runs: number; best: number }>();
    for (const r of runs) {
      const k = `${r.openingId}|${r.side}`;
      const e = m.get(k) ?? { name: `${nameOf(r.openingId)} (${r.side[0]!.toUpperCase()})`, moves: 0, correct: 0, runs: 0, best: 0 };
      e.moves += r.depth;
      e.correct += r.correct;
      e.runs++;
      e.best = Math.max(e.best, r.score);
      m.set(k, e);
    }
    return [...m.values()].map((e) => ({ ...e, accuracy: e.moves ? Math.round((e.correct / e.moves) * 100) : 0 }));
  }, [runs, reps]);

  const history = useMemo(
    () =>
      runs
        .slice(0, 30)
        .reverse()
        .map((r, i) => ({ n: i + 1, score: r.score, depth: r.depth })),
    [runs],
  );

  const leakBars = useMemo(
    () =>
      [...leaks]
        .sort((a, b) => b.fails - a.fails)
        .slice(0, 10)
        .map((l) => {
          const tail = toPgn(l.path.slice(-2), Math.max(0, l.path.length - 2)) || 'start';
          return { label: `${tail} → ${l.correctMove}`, fails: l.fails, heat: l.weight, opening: nameOf(l.openingId) };
        }),
    [leaks, reps],
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Stats</h2>
          <p className="muted">Everything is stored locally in this browser.</p>
        </div>
        {runs.length > 0 && (
          <button
            className="btn ghost"
            onClick={() => {
              if (window.confirm('Delete your run history?')) {
                clearRuns();
                setRuns([]);
              }
            }}
          >
            Reset history
          </button>
        )}
      </div>

      <div className="tiles">
        <Tile label="Runs" value={totals.count} />
        <Tile label="Best score" value={totals.best} accent />
        <Tile label="Accuracy" value={`${totals.acc}%`} />
        <Tile label="Avg depth" value={totals.avgDepth.toFixed(1)} />
        <Tile label="Perfect runs" value={totals.perfect} />
      </div>

      {runs.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">♟</div>
          <p>Play a run to start filling these charts.</p>
        </div>
      ) : (
        <div className="charts">
          <section className="chart-card">
            <h3>Score, last {history.length} runs</h3>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#232838" vertical={false} />
                <XAxis dataKey="n" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip {...TOOLTIP} />
                <Line type="monotone" dataKey="score" stroke="#c8f53c" strokeWidth={2.5} dot={{ r: 3, fill: '#c8f53c' }} />
              </LineChart>
            </ResponsiveContainer>
          </section>

          <section className="chart-card">
            <h3>Accuracy per opening</h3>
            <ResponsiveContainer width="100%" height={Math.max(160, perOpening.length * 44)}>
              <BarChart data={perOpening} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                <CartesianGrid stroke="#232838" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} unit="%" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" width={150} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip {...TOOLTIP} formatter={(v) => [`${String(v)}%`, 'accuracy']} />
                <Bar dataKey="accuracy" radius={[0, 6, 6, 0]} barSize={18}>
                  {perOpening.map((e, i) => (
                    <Cell key={i} fill={e.accuracy >= 80 ? '#c8f53c' : e.accuracy >= 60 ? '#ffb547' : '#ff5470'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </section>

          <section className="chart-card wide">
            <h3>Biggest leaks</h3>
            {leakBars.length === 0 ? (
              <p className="muted">No leaks recorded.</p>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, leakBars.length * 34)}>
                <BarChart data={leakBars} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                  <CartesianGrid stroke="#232838" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="label" width={190} tick={AXIS} tickLine={false} axisLine={false} />
                  <Tooltip {...TOOLTIP} labelFormatter={(l, p) => `${String(p?.[0]?.payload?.opening ?? '')}: ${String(l)}`} />
                  <Bar dataKey="fails" name="misses" radius={[0, 6, 6, 0]} barSize={16}>
                    {leakBars.map((e, i) => (
                      <Cell key={i} fill={e.heat > 1.5 ? '#ff5470' : e.heat > 0.4 ? '#ffb547' : '#8b7bff'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </section>

          <section className="chart-card wide">
            <h3>Recent runs</h3>
            <table className="runs">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Opening</th>
                  <th>Side</th>
                  <th>Depth</th>
                  <th>Misses</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {runs.slice(0, 15).map((r) => (
                  <tr key={r.id}>
                    <td>{new Date(r.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                    <td>{r.openingName}</td>
                    <td>{r.side}</td>
                    <td>{r.depth}</td>
                    <td>{r.mistakes}</td>
                    <td className="num">{r.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, accent }: { label: string; value: string | number; accent?: boolean }) {
  return (
    <div className={`tile ${accent ? 'accent' : ''}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
