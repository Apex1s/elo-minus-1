import { MAX_MOVES, multiplier, START_LIVES } from '../lib/scoring';
import type { Side } from '../lib/types';

export function Hearts({ lives }: { lives: number }) {
  return (
    <div className="hearts" aria-label={`${lives} lives left`}>
      {Array.from({ length: START_LIVES }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" className={`heart ${i < lives ? 'full' : 'lost'}`} aria-hidden>
          <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3.1 1.6-1.9 3.1-3.1 5.2-3.1 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z" />
        </svg>
      ))}
    </div>
  );
}

export function Combo({ streak, pulse }: { streak: number; pulse: number }) {
  const m = multiplier(streak);
  return (
    <div className={`combo ${m > 1 ? 'hot' : ''}`} key={pulse}>
      <span className="combo-x">x{m}</span>
      <span className="combo-label">{streak} streak</span>
    </div>
  );
}

export function Depth({ moves }: { moves: number }) {
  return (
    <div className="depth" aria-label={`Move ${moves} of ${MAX_MOVES}`}>
      <div className="depth-label">
        <span>Depth</span>
        <b>
          {moves}/{MAX_MOVES}
        </b>
      </div>
      <div className="depth-track">
        {Array.from({ length: MAX_MOVES }, (_, i) => (
          <i key={i} className={i < moves ? 'on' : ''} />
        ))}
      </div>
    </div>
  );
}

export function EvalBar({ cp, mate, orientation }: { cp: number | null; mate: number | null; orientation: Side }) {
  const v = cp ?? 0;
  const whitePct = mate !== null ? (mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.0045 * v)) - 1);
  const label = cp === null ? '…' : mate !== null ? `M${Math.abs(mate)}` : `${v > 0 ? '+' : ''}${(v / 100).toFixed(1)}`;
  return (
    <div className={`evalbar ${orientation === 'black' ? 'flip' : ''}`} title="Stockfish evaluation (White's view)">
      <div className="evalbar-white" style={{ height: `${whitePct}%` }} />
      <span className={`evalbar-label ${v >= 0 ? 'w' : 'b'}`}>{label}</span>
    </div>
  );
}
