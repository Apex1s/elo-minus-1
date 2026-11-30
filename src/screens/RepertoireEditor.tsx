import { useState } from 'react';
import { parsePgnLines, toPgn } from '../lib/pgn';
import { slugify, starterRepertoires } from '../lib/repertoire';
import type { Repertoire, Side } from '../lib/types';

interface Props {
  reps: Repertoire[];
  onChange: (reps: Repertoire[]) => void;
}

export function RepertoireEditor({ reps, onChange }: Props) {
  const [selId, setSelId] = useState(reps[0]?.id ?? '');
  const [pgn, setPgn] = useState('');
  const [lineName, setLineName] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [newName, setNewName] = useState('');
  const [newSide, setNewSide] = useState<Side>('white');

  const rep = reps.find((r) => r.id === selId) ?? reps[0];

  const update = (r: Repertoire) => onChange(reps.map((x) => (x.id === r.id ? r : x)));

  const importPgn = () => {
    if (!rep) return;
    const res = parsePgnLines(pgn);
    if (res.lines.length === 0) {
      setMsg({ kind: 'err', text: res.errors[0] ?? 'No moves found in that PGN.' });
      return;
    }
    const existing = new Set(rep.lines.map((l) => parsePgnLines(l.pgn).lines.map((x) => x.join(' ')).join('|')));
    const fresh = res.lines.filter((l) => !existing.has(l.join(' ')));
    const base = lineName.trim() || 'Imported line';
    const added = fresh.map((l, i) => ({ name: fresh.length > 1 ? `${base} ${i + 1}` : base, pgn: toPgn(l) }));
    update({ ...rep, lines: [...rep.lines, ...added] });
    setPgn('');
    setLineName('');
    const skipped = res.lines.length - fresh.length;
    setMsg({
      kind: res.errors.length ? 'err' : 'ok',
      text: `Added ${added.length} line${added.length === 1 ? '' : 's'}${skipped ? `, ${skipped} duplicate skipped` : ''}${res.errors.length ? ` · ${res.errors.length} illegal: ${res.errors[0]}` : ''}.`,
    });
  };

  const createOpening = () => {
    const name = newName.trim();
    if (!name) return;
    let id = slugify(name);
    while (reps.some((r) => r.id === id)) id += '-2';
    const r: Repertoire = { id, name, side: newSide, lines: [] };
    onChange([...reps, r]);
    setSelId(id);
    setNewName('');
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Your repertoire</h2>
          <p className="muted">These are the moves you're expected to know. Paste PGN to add more. Variations in brackets turn into their own lines.</p>
        </div>
        <button
          className="btn ghost"
          onClick={() => {
            if (window.confirm('Go back to the starter openings? Anything you added will be lost.')) {
              const s = starterRepertoires();
              onChange(s);
              setSelId(s[0]?.id ?? '');
            }
          }}
        >
          Back to the starter set
        </button>
      </div>

      <div className="rep-layout">
        <nav className="rep-list">
          {reps.map((r) => (
            <button key={r.id} className={`rep-item ${rep?.id === r.id ? 'on' : ''}`} onClick={() => setSelId(r.id)}>
              <b>{r.name}</b>
              <span className="muted small">
                {r.side} · {r.lines.length} lines
              </span>
            </button>
          ))}
          <div className="rep-new">
            <input placeholder="New opening name" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <div className="row">
              <select value={newSide} onChange={(e) => setNewSide(e.target.value as Side)}>
                <option value="white">White</option>
                <option value="black">Black</option>
              </select>
              <button className="btn" onClick={createOpening} disabled={!newName.trim()}>
                Add
              </button>
            </div>
          </div>
        </nav>

        {rep && (
          <section className="rep-detail">
            <div className="rep-detail-head">
              <h3>{rep.name}</h3>
              <button
                className="linkish danger"
                onClick={() => {
                  if (window.confirm(`Delete "${rep.name}" and all its lines?`)) {
                    const next = reps.filter((r) => r.id !== rep.id);
                    onChange(next);
                    setSelId(next[0]?.id ?? '');
                  }
                }}
              >
                delete opening
              </button>
            </div>
            <ul className="lines">
              {rep.lines.length === 0 && <li className="muted">No lines yet. Paste some PGN below to get started.</li>}
              {rep.lines.map((l, i) => (
                <li key={`${l.name}-${i}`}>
                  <div>
                    <b>{l.name}</b>
                    <code>{l.pgn}</code>
                  </div>
                  <button className="linkish danger" onClick={() => update({ ...rep, lines: rep.lines.filter((_, j) => j !== i) })}>
                    remove
                  </button>
                </li>
              ))}
            </ul>

            <div className="import">
              <h4>Import PGN</h4>
              <input placeholder="Line name (optional)" value={lineName} onChange={(e) => setLineName(e.target.value)} />
              <textarea
                rows={5}
                placeholder="1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 (3... Nf6 4. d3) 4. c3"
                value={pgn}
                onChange={(e) => setPgn(e.target.value)}
                spellCheck={false}
              />
              <div className="row">
                <button className="btn primary" onClick={importPgn} disabled={!pgn.trim()}>
                  Add lines
                </button>
                {msg && <span className={msg.kind === 'ok' ? 'good' : 'bad'}>{msg.text}</span>}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
