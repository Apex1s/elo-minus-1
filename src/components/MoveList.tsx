import { useEffect, useRef } from 'react';
import type { PlyEntry } from '../hooks/useRun';

/** A paper scoresheet: ruled rows, your slips crossed out in red pencil with the better move pencilled in. */
export function MoveList({ plies, minRows = 12 }: { plies: PlyEntry[]; minRows?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the row being written in view, without jumping past the earlier moves.
  useEffect(() => {
    const box = ref.current;
    const row = box?.querySelectorAll<HTMLElement>('.sheet-row')[Math.max(0, Math.ceil(plies.length / 2) - 1)];
    if (!box || !row) return;
    const target = row.offsetTop + row.offsetHeight - box.clientHeight + 8;
    box.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }, [plies.length]);

  const rows: [PlyEntry | undefined, PlyEntry | undefined][] = [];
  for (let i = 0; i < plies.length; i += 2) rows.push([plies[i], plies[i + 1]]);
  while (rows.length < minRows) rows.push([undefined, undefined]);

  return (
    <div className="sheet" ref={ref}>
      <div className="sheet-head">
        <span />
        <span>White</span>
        <span>Black</span>
      </div>
      {rows.map(([w, b], i) => (
        <div className="sheet-row" key={i}>
          <span className="sheet-n">{i + 1}</span>
          <Ply p={w} />
          <Ply p={b} />
        </div>
      ))}
    </div>
  );
}

function Ply({ p }: { p: PlyEntry | undefined }) {
  if (!p) return <span className="ply" />;
  return (
    <span className={`ply v-${p.verdict}`} title={p.better ? `Better was ${p.better}` : undefined}>
      <span className="ply-san">{p.san}</span>
      {p.better && <span className="ply-better">{p.better}</span>}
      {p.delta !== undefined && Math.abs(p.delta) >= 1 && (
        <span className={`ply-delta ${p.delta > 0 ? 'up' : 'down'}`} title="Change in this player's winning chances">
          {p.delta > 0 ? '+' : ''}
          {Math.round(p.delta)}%
        </span>
      )}
    </span>
  );
}
