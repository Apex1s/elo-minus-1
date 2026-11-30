// Builds src/data/openings.json from the Lichess chess-openings TSV files (CC0).
// Usage: node scripts/build-openings.mjs <folder with a.tsv ... e.tsv>
// Source: https://github.com/lichess-org/chess-openings
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const src = process.argv[2];
if (!src) {
  console.error('usage: node scripts/build-openings.mjs <tsv folder>');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = [];
let skipped = 0;

for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(src, `${f}.tsv`), 'utf8').split(/\r?\n/).slice(1);
  for (const row of rows) {
    if (!row.trim()) continue;
    const [eco, name, pgn] = row.split('\t');
    if (!eco || !name || !pgn || !/^[A-E]\d\d$/.test(eco)) {
      skipped++;
      continue;
    }
    const c = new Chess();
    try {
      for (const tok of pgn.split(/\s+/)) if (tok && !/^\d+\.+$/.test(tok)) c.move(tok);
    } catch {
      skipped++;
      continue;
    }
    // [eco, name, moves as space-separated SAN]
    out.push([eco, name.trim(), c.history().join(' ')]);
  }
}

writeFileSync(join(root, 'src/data/openings.json'), JSON.stringify(out));
console.log(`wrote ${out.length} openings (${skipped} skipped)`);
