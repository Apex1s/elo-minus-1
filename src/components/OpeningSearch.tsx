import { useEffect, useMemo, useState } from 'react';
import { likelySide, loadCatalog, searchCatalog, toRepertoire, type CatalogEntry } from '../lib/catalog';
import { toPgn } from '../lib/pgn';
import type { Repertoire } from '../lib/types';

interface Props {
  picked: Repertoire[];
  selectedId: string;
  onPick: (rep: Repertoire) => void;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

const EXAMPLES = ['Caro-Kann', "King's Indian", 'Ruy Lopez: Berlin', 'Scandinavian', 'Dutch', 'B12', 'Grob'];

/** Search every named opening (Lichess catalog, about 3,900 lines) and train any of them. */
export function OpeningSearch({ picked, selectedId, onPick, onSelect, onRemove }: Props) {
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  const ensure = async () => {
    if (catalog) return catalog;
    setBusy(true);
    const c = await loadCatalog();
    setCatalog(c);
    setBusy(false);
    return c;
  };

  useEffect(() => {
    if (q && !catalog) void ensure();
  }, [q]);

  const results = useMemo(() => (catalog && q.trim() ? searchCatalog(catalog, q, 10) : []), [catalog, q]);

  const pick = (e: CatalogEntry) => {
    onPick(toRepertoire(e, likelySide(e)));
    setQ('');
  };

  const surprise = async () => {
    const c = await ensure();
    const e = c[Math.floor(Math.random() * c.length)];
    if (e) pick(e);
  };

  return (
    <div className="any-opening">
      <div className="any-head">
        <b>Or any other opening</b>
        <span className="muted small">{catalog ? catalog.length.toLocaleString('en-US') : '3,865'} named lines, A00 to E99</span>
      </div>
      <div className="search-row">
        <input
          type="search"
          value={q}
          placeholder="Search by name, ECO code or moves..."
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => void ensure()}
          aria-label="Search openings"
        />
        <button className="btn" onClick={() => void surprise()}>
          Surprise me
        </button>
      </div>

      {q.trim() === '' && (
        <div className="examples">
          Try{' '}
          {EXAMPLES.map((x, i) => (
            <span key={x}>
              <button className="linkish" onClick={() => setQ(x)}>
                {x}
              </button>
              {i < EXAMPLES.length - 1 ? ', ' : ''}
            </span>
          ))}
        </div>
      )}

      {q.trim() !== '' && (
        <ul className="results">
          {busy && <li className="muted">Opening the book...</li>}
          {!busy && results.length === 0 && <li className="muted">Nothing called that. Try fewer words, or an ECO code like C42.</li>}
          {results.map((e) => (
            <li key={`${e.eco}-${e.name}-${e.moves.length}`}>
              <button onClick={() => pick(e)}>
                <span className="eco">{e.eco}</span>
                <span className="res-name">{e.name}</span>
                <span className="res-moves">{toPgn(e.moves)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {picked.length > 0 && (
        <div className="picked">
          {picked.map((r) => (
            <span key={r.id} className={`pick ${selectedId === r.id ? 'on' : ''}`}>
              <button className="pick-name" onClick={() => onSelect(r.id)} title={r.blurb}>
                <span className="eco">{r.eco}</span> {r.name}
              </button>
              <button className="pick-x" onClick={() => onRemove(r.id)} aria-label={`Remove ${r.name}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
