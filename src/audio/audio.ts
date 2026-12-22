import { AudioManager } from './AudioManager';
import type { AudioPreferences } from './audioConfig';

const STORAGE_KEY = 'aurora.audio';

/** Shared audio instance. Creates no AudioContext until unlock() is called from a user gesture. */
export const audio = new AudioManager({
  createContext: () => (typeof AudioContext === 'undefined' ? null : new AudioContext({ latencyHint: 'interactive' })),
  fetchFile: async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.arrayBuffer();
  },
  loadPreferences: () => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      return saved && typeof saved === 'object' ? (saved as Partial<AudioPreferences>) : {};
    } catch {
      return {}; // storage blocked or corrupted: use the defaults
    }
  },
  savePreferences: (p) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    } catch {
      // Private mode or full storage: the setting still applies to this visit.
    }
  },
  random: Math.random,
});
