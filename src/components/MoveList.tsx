import { useEffect, useRef } from 'react';
import type { PlyEntry } from '../hooks/useRun';

export function MoveList({ plies }: { plies: PlyEntry[] }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: 'smooth' });
  }, [plies.length]);

  const rows: [PlyEntry | undefined, PlyEntry | undefined][] = [];
  for (let i = 0; i < plies.length; i += 2) rows.push([plies[i], plies[i + 1]]);

  return (
    <ol className="movelist" ref={ref}>
      {rows.length === 0 && <li className="movelist-empty">Moves appear here</li>}
      {rows.map(([w, b], i) => (
        <li key={i}>
          <span className="mn">{i + 1}.</span>
          <Ply p={w} />
          <Ply p={b} />
        </li>
      ))}
    </ol>
  );
}

function Ply({ p }: { p: PlyEntry | undefined }) {
  if (!p) return <span className="ply" />;
  return (
    <span className={`ply v-${p.verdict}`} title={p.better ? `Better was ${p.better}` : undefined}>
      {p.san}
      {p.better && <em className="better">{p.better}</em>}
    </span>
  );
}
