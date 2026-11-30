import { loadJSON, saveJSON } from './storage';
import type { Side } from './types';

export interface Settings {
  side: Side;
  openingId: string;
  bracketId: string;
  sound: boolean;
  pool: 'lichess' | 'masters' | 'engine';
  engineElo: number;
  /** Show a hint arrow for the right move on each of your turns. */
  hints: boolean;
}

const KEY = 'gr.settings.v1';
const DEFAULTS: Settings = { side: 'white', openingId: 'italian', bracketId: 'inter', sound: false, pool: 'masters', engineElo: 2000, hints: true };

export function loadSettings(): Settings {
  return { ...DEFAULTS, ...loadJSON<Partial<Settings>>(KEY, {}) };
}

export function saveSettings(s: Settings): void {
  saveJSON(KEY, s);
}
