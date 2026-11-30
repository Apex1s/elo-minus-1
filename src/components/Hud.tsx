import { MAX_MOVES, multiplier, START_LIVES } from '../lib/scoring';
import type { Side } from '../lib/types';

const HEART =
  'M12 20.5s-7.2-4.4-9.2-8.8C1.4 8.5 3.3 4.8 6.9 4.8c2 0 3.5 1.1 5.1 3 1.6-1.9 3.1-3 5.1-3 3.6 0 5.5 3.7 4.1 6.9-2 4.4-9.2 8.8-9.2 8.8z';

export function Hearts({ lives }: { lives: number }) {
  return (
    <div className="hearts" aria-label={`${lives} of ${START_LIVES} hearts left`}>
      {Array.from({ length: START_LIVES }, (_, i) => {
        const state = lives >= i + 1 ? 'full' : lives >= i + 0.5 ? 'half' : 'lost';
        return (
          <svg key={i} viewBox="0 0 24 24" className={`heart ${state}`} aria-hidden>
            <defs>
              <clipPath id={`half-${i}`}>
                <rect x="0" y="0" width="12" height="24" />
              </clipPath>
            </defs>
            <path className="heart-outline" d={HEART} />
            {state !== 'lost' && <path className="heart-fill" d={HEART} clipPath={state === 'half' ? `url(#half-${i})` : undefined} />}
          </svg>
        );
      })}
    </div>
  );
}

export function Combo({ streak, pulse }: { streak: number; pulse: number }) {
  const m = multiplier(streak);
  return (
    <div className={`combo ${m > 1 ? 'hot' : ''}`} key={pulse} title={`${streak} correct in a row`}>
      <b>x{m}</b>
      <span>{streak > 0 ? `${streak} in a row` : 'no streak'}</span>
    </div>
  );
}

/** Twelve pawns: one per move you have to survive. */
export function Depth({ moves, side }: { moves: number; side: Side }) {
  return (
    <div className="depth" aria-label={`Move ${moves} of ${MAX_MOVES}`}>
      <span className="depth-label">
        Move <b>{Math.min(moves + 1, MAX_MOVES)}</b> of {MAX_MOVES}
      </span>
      <div className="depth-pawns">
        {Array.from({ length: MAX_MOVES }, (_, i) => (
          <i key={i} className={i < moves ? 'done' : i === moves ? 'now' : ''}>
            {side === 'white' ? '♙' : '♟'}
          </i>
        ))}
      </div>
    </div>
  );
}

export function EvalBar({ cp, mate, orientation }: { cp: number | null; mate: number | null; orientation: Side }) {
  const v = cp ?? 0;
  const whitePct = mate !== null ? (mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.0045 * v)) - 1);
  const label = cp === null ? '' : mate !== null ? `M${Math.abs(mate)}` : `${v > 0 ? '+' : ''}${(v / 100).toFixed(1)}`;
  return (
    <div className={`evalbar ${orientation === 'black' ? 'flip' : ''}`} title="Stockfish's opinion, from White's side">
      <div className="evalbar-white" style={{ height: `${whitePct}%` }} />
      {label && <span className={`evalbar-label ${v >= 0 ? 'w' : 'b'}`}>{label}</span>}
    </div>
  );
}
