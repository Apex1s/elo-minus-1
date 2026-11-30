import { useMemo, useState, type CSSProperties } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess, type Square } from 'chess.js';
import type { Side } from '../lib/types';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
}

interface Props {
  id: string;
  fen: string;
  orientation: Side;
  interactive?: boolean;
  onMove?: (from: string, to: string) => boolean;
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  showNotation?: boolean;
}

const LIGHT: CSSProperties = { backgroundColor: '#ecd8b6' };
const DARK: CSSProperties = { backgroundColor: '#b07d55' };
const LAST: CSSProperties = { backgroundColor: 'rgba(214, 168, 64, 0.55)' };
const SELECTED: CSSProperties = { backgroundColor: 'rgba(110, 140, 70, 0.7)' };
const TARGET: CSSProperties = { background: 'radial-gradient(circle, rgba(60,40,20,.38) 20%, transparent 22%)' };
const CAPTURE: CSSProperties = { background: 'radial-gradient(circle, transparent 58%, rgba(60,40,20,.38) 60%)' };

export function Board({ id, fen, orientation, interactive = false, onMove, lastMove, arrows, showNotation = true }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [selFen, setSelFen] = useState(fen);
  // Clear selection whenever the position changes.
  const activeSel = selFen === fen ? selected : null;

  const turnColor = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const myColor = orientation === 'white' ? 'w' : 'b';
  const canAct = interactive && turnColor === myColor;

  const targets = useMemo(() => {
    if (!activeSel) return [] as { to: string; capture: boolean }[];
    try {
      return new Chess(fen)
        .moves({ square: activeSel as Square, verbose: true })
        .map((m) => ({ to: m.to, capture: !!m.captured }));
    } catch {
      return [];
    }
  }, [activeSel, fen]);

  const squareStyles = useMemo(() => {
    const s: Record<string, CSSProperties> = {};
    if (lastMove) {
      s[lastMove.from] = LAST;
      s[lastMove.to] = LAST;
    }
    if (activeSel) s[activeSel] = SELECTED;
    for (const t of targets) s[t.to] = { ...(s[t.to] ?? {}), ...(t.capture ? CAPTURE : TARGET) };
    return s;
  }, [lastMove, activeSel, targets]);

  const pieceAt = (sq: string): string | null => {
    try {
      const p = new Chess(fen).get(sq as Square);
      return p ? p.color : null;
    } catch {
      return null;
    }
  };

  const select = (sq: string | null) => {
    setSelected(sq);
    setSelFen(fen);
  };

  return (
    <Chessboard
      options={{
        id,
        position: fen,
        boardOrientation: orientation,
        showNotation,
        animationDurationInMs: 180,
        allowDragging: canAct,
        allowDrawingArrows: false,
        lightSquareStyle: LIGHT,
        darkSquareStyle: DARK,
        squareStyles,
        boardStyle: { borderRadius: 3, overflow: 'hidden' },
        arrows: (arrows ?? []).map((a) => ({ startSquare: a.from, endSquare: a.to, color: a.color })),
        canDragPiece: ({ piece }) => canAct && piece.pieceType.startsWith(myColor),
        onPieceDrop: ({ sourceSquare, targetSquare }) => {
          select(null);
          if (!canAct || !targetSquare || !onMove) return false;
          return onMove(sourceSquare, targetSquare);
        },
        onSquareClick: ({ square }) => {
          if (!canAct || !onMove) return;
          if (activeSel && targets.some((t) => t.to === square)) {
            select(null);
            onMove(activeSel, square);
            return;
          }
          if (pieceAt(square) === myColor) select(square === activeSel ? null : square);
          else select(null);
        },
      }}
    />
  );
}
