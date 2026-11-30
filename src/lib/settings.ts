import { loadJSON, saveJSON } from './storage';
import type { Side } from './types';

export interface Settings {
  side: Side;
  openingId: string;
  bracketId: string;
  sound: boolean;
}

const KEY = 'gr.settings.v1';
const DEFAULTS: Settings = { side: 'white', openingId: 'italian', bracketId: 'inter', sound: false };

export function loadSettings(): Settings {
  return { ...DEFAULTS, ...loadJSON<Partial<Settings>>(KEY, {}) };
}

export function saveSettings(s: Settings): void {
  saveJSON(KEY, s);
}
