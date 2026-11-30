import { Chess } from 'chess.js';

interface Node {
  san: string;
  parent: Node | null;
  children: Node[];
}

export interface PgnParseResult {
  lines: string[][];
  errors: string[];
}

const RESULT = /^(1-0|0-1|1\/2-1\/2|\*)$/;
const MOVE_NUMBER = /^\d+\.*$/;

/**
 * Parses PGN text (one or many games, with optional headers, comments, NAGs and
 * nested variations) into a list of SAN lines, one per leaf of the move tree.
 * Every line is validated with chess.js; illegal lines are reported in `errors`.
 */
export function parsePgnLines(text: string): PgnParseResult {
  const cleaned = text
    .replace(/\[[^\]]*\]/g, ' ') // headers
    .replace(/\{[^}]*\}/g, ' ') // comments
    .replace(/;[^\n]*/g, ' ') // rest-of-line comments
    .replace(/\$\d+/g, ' ') // NAGs
    .replace(/(\d+)(\.+)/g, ' $1$2 ') // split "1.e4" and "1...e5"
    .replace(/([()])/g, ' $1 ');

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const root: Node = { san: '', parent: null, children: [] };
  let cur: Node = root;
  const stack: Node[] = [];

  for (const tok of tokens) {
    if (tok === '(') {
      stack.push(cur);
      cur = cur.parent ?? root;
    } else if (tok === ')') {
      cur = stack.pop() ?? root;
    } else if (RESULT.test(tok)) {
      if (stack.length === 0) cur = root;
    } else if (MOVE_NUMBER.test(tok) || /^\.+$/.test(tok)) {
      continue;
    } else {
      const san = tok.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
      let child = cur.children.find((c) => c.san === san);
      if (!child) {
        child = { san, parent: cur, children: [] };
        cur.children.push(child);
      }
      cur = child;
    }
  }

  const raw: string[][] = [];
  const walk = (n: Node, path: string[]) => {
    if (n.children.length === 0) {
      if (path.length) raw.push(path);
      return;
    }
    for (const c of n.children) walk(c, [...path, c.san]);
  };
  walk(root, []);

  const lines: string[][] = [];
  const errors: string[] = [];
  for (const line of raw) {
    const c = new Chess();
    const out: string[] = [];
    let ok = true;
    for (const san of line) {
      try {
        out.push(c.move(san).san);
      } catch {
        errors.push(`Illegal move "${san}" after ${out.length ? toPgn(out) : 'the start'}`);
        ok = false;
        break;
      }
    }
    if (ok) lines.push(out);
  }
  return { lines, errors };
}

/** Formats SAN moves as "1. e4 e5 2. Nf3". */
export function toPgn(sans: readonly string[], startPly = 0): string {
  return sans
    .map((s, i) => {
      const ply = startPly + i;
      if (ply % 2 === 0) return `${ply / 2 + 1}. ${s}`;
      return i === 0 ? `${Math.floor(ply / 2) + 1}... ${s}` : s;
    })
    .join(' ');
}
