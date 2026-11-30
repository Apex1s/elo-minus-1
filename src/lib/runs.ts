import type { RunRecord } from './types';
import { loadJSON, saveJSON } from './storage';

const KEY = 'gr.runs.v1';

export function loadRuns(): RunRecord[] {
  const v = loadJSON<RunRecord[]>(KEY, []);
  return Array.isArray(v) ? v : [];
}

export function saveRun(run: RunRecord): RunRecord[] {
  const runs = [run, ...loadRuns()].slice(0, 300);
  saveJSON(KEY, runs);
  return runs;
}

export function clearRuns(): void {
  saveJSON(KEY, []);
}
