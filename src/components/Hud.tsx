import { MAX_MOVES, multiplier } from '../lib/scoring';
import type { Side } from '../lib/types';

/** Big winning-chances number for a nameplate, with a small bar under it. */
export function WinBadge({ pct, label }: { pct: number | null; label: string }) {
  const v = pct === null ? null : Math.round(pct);
  const tone = v === null ? '' : v >= 60 ? 'up' : v <= 40 ? 'down' : 'even';
  return (
    <div className={`winbadge ${tone}`} title={`${label}: winning chances`}>
      <b>{v === null ? '...' : `${v}%`}</b>
      <span>{label}</span>
      <i style={{ width: `${v ?? 50}%` }} />
    </div>
  );
}

export function Combo({ streak, pulse }: { streak: number; pulse: number }) {
  const m = multiplier(streak);
  return (
    <div className={`combo ${m > 1 ? 'hot' : ''}`} key={pulse} title={`${streak} good moves in a row`}>
      <b>x{m}</b>
      <span>{streak > 0 ? `${streak} in a row` : 'no streak'}</span>
    </div>
  );
}

/** Twelve pawns: one per move of the opening you have to play. */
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

/**
 * Your winning chances after every half-move, drawn like a pencil line on graph paper.
 * Dots mark each move: yours in ink, the opponent's hollow.
 */
export function WinChart({ history, side, plies = 24 }: { history: number[]; side: Side; plies?: number }) {
  const W = 300;
  const H = 86;
  const n = Math.max(plies, history.length - 1, 1);
  const x = (i: number) => 6 + (i / n) * (W - 12);
  const y = (v: number) => 6 + (1 - v / 100) * (H - 12);
  const pts = history.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const firstMine = side === 'white' ? 1 : 2;
  const last = history[history.length - 1];
  return (
    <div className="winchart">
      <div className="winchart-head">
        <span>Your winning chances</span>
        {last !== undefined && <b>{Math.round(last)}%</b>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Winning chances after each move">
        <rect x="0" y="0" width={W} height={y(50)} className="wc-up" />
        <rect x="0" y={y(50)} width={W} height={H - y(50)} className="wc-down" />
        <line x1="0" x2={W} y1={y(50)} y2={y(50)} className="wc-mid" />
        {history.length > 1 && <polyline points={pts} className="wc-line" />}
        {history.map((v, i) =>
          i === 0 ? null : (
            <circle key={i} cx={x(i)} cy={y(v)} r={2.6} className={(i - firstMine) % 2 === 0 ? 'wc-me' : 'wc-opp'} />
          ),
        )}
      </svg>
      <div className="winchart-foot">
        <span>start</span>
        <span>move 12</span>
      </div>
    </div>
  );
}

export function EvalBar({ cp, mate, orientation }: { cp: number | null; mate: number | null; orientation: Side }) {
  const v = cp ?? 0;
  const whitePct = mate !== null ? (mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * v)) - 1);
  const label = cp === null ? '' : mate !== null ? `M${Math.abs(mate)}` : `${v > 0 ? '+' : ''}${(v / 100).toFixed(1)}`;
  return (
    <div className={`evalbar ${orientation === 'black' ? 'flip' : ''}`} title="Stockfish's opinion, from White's side">
      <div className="evalbar-white" style={{ height: `${whitePct}%` }} />
      {label && <span className={`evalbar-label ${v >= 0 ? 'w' : 'b'}`}>{label}</span>}
    </div>
  );
}
