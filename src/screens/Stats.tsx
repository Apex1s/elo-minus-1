import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { clearRuns, loadRuns } from '../lib/runs';
import { loadLeaks } from '../lib/leaks';
import { toPgn } from '../lib/pgn';
import type { Repertoire, RunRecord } from '../lib/types';

const AXIS = { stroke: '#a8977f', fontSize: 12, fontFamily: 'Karla Variable, sans-serif' };
const TOOLTIP = {
  contentStyle: { background: '#f4ecdc', border: '1px solid #d8c9ad', borderRadius: 4, color: '#2b2118', fontSize: 13 },
  cursor: { fill: 'rgba(214,168,64,0.08)' },
};

export function Stats({ reps }: { reps: Repertoire[] }) {
  const [runs, setRuns] = useState<RunRecord[]>(loadRuns);
  const leaks = useMemo(loadLeaks, []);
  const nameOf = (id: string) => reps.find((r) => r.id === id)?.name ?? id;

  const totals = useMemo(() => {
    const moves = runs.reduce((s, r) => s + r.depth, 0);
    // Newer runs store real move accuracy; older ones fall back to the share of good moves.
    const accRuns = runs.filter((r) => r.depth > 0);
    const accAvg = accRuns.length ? accRuns.reduce((s, r) => s + (r.accuracy ?? (r.correct / r.depth) * 100), 0) / accRuns.length : 0;
    return {
      count: runs.length,
      best: Math.max(0, ...runs.map((r) => r.score)),
      avgDepth: runs.length ? moves / runs.length : 0,
      acc: moves ? Math.round(accAvg) : 0,
      perfect: runs.filter((r) => r.depth >= 12 && r.mistakes === 0).length,
    };
  }, [runs]);

  const perOpening = useMemo(() => {
    const m = new Map<string, { name: string; moves: number; correct: number; runs: number; best: number }>();
    for (const r of runs) {
      const k = `${r.openingId}|${r.side}`;
      const e = m.get(k) ?? { name: `${nameOf(r.openingId)} (${r.side[0]!.toUpperCase()})`, moves: 0, correct: 0, runs: 0, best: 0 };
      e.moves += r.depth;
      e.correct += r.accuracy !== undefined ? (r.accuracy / 100) * r.depth : r.correct;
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
          <h2>Your record</h2>
          <p className="muted">Every game you play, kept in this browser.</p>
        </div>
        {runs.length > 0 && (
          <button
            className="btn ghost"
            onClick={() => {
              if (window.confirm('Throw away your whole game history?')) {
                clearRuns();
                setRuns([]);
              }
            }}
          >
            Start fresh
          </button>
        )}
      </div>

      <div className="tiles">
        <Tile label="Games played" value={totals.count} />
        <Tile label="Best score" value={totals.best} accent />
        <Tile label="Accuracy" value={`${totals.acc}%`} />
        <Tile label="Average moves reached" value={totals.avgDepth.toFixed(1)} />
        <Tile label="Perfect games" value={totals.perfect} />
      </div>

      {runs.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">♟</div>
          <p>No games yet. Play one and this page starts filling up.</p>
        </div>
      ) : (
        <div className="charts">
          <section className="chart-card">
            <h3>Your last {history.length} scores</h3>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#3a2f25" strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="n" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip {...TOOLTIP} />
                <Line type="monotone" dataKey="score" stroke="#d6a840" strokeWidth={2.5} dot={{ r: 3.5, fill: '#d6a840' }} />
              </LineChart>
            </ResponsiveContainer>
          </section>

          <section className="chart-card">
            <h3>How accurate you are, by opening</h3>
            <ResponsiveContainer width="100%" height={Math.max(160, perOpening.length * 44)}>
              <BarChart data={perOpening} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                <CartesianGrid stroke="#3a2f25" strokeDasharray="2 4" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} unit="%" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" width={150} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip {...TOOLTIP} formatter={(v) => [`${String(v)}%`, 'accuracy']} />
                <Bar dataKey="accuracy" radius={[0, 6, 6, 0]} barSize={18}>
                  {perOpening.map((e, i) => (
                    <Cell key={i} fill={e.accuracy >= 80 ? '#7d9a4f' : e.accuracy >= 60 ? '#d6a840' : '#c25a3f'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </section>

          <section className="chart-card wide">
            <h3>Positions you miss most</h3>
            {leakBars.length === 0 ? (
              <p className="muted">No slips recorded. Nice.</p>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, leakBars.length * 34)}>
                <BarChart data={leakBars} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                  <CartesianGrid stroke="#3a2f25" strokeDasharray="2 4" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="label" width={190} tick={AXIS} tickLine={false} axisLine={false} />
                  <Tooltip {...TOOLTIP} labelFormatter={(l, p) => `${String(p?.[0]?.payload?.opening ?? '')}: ${String(l)}`} />
                  <Bar dataKey="fails" name="misses" radius={[0, 6, 6, 0]} barSize={16}>
                    {leakBars.map((e, i) => (
                      <Cell key={i} fill={e.heat > 1.5 ? '#c25a3f' : e.heat > 0.4 ? '#d6a840' : '#8c7b66'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </section>

          <section className="chart-card wide">
            <h3>Recent games</h3>
            <table className="runs">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Opening</th>
                  <th>Side</th>
                  <th>Reached</th>
                  <th>Slips</th>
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
