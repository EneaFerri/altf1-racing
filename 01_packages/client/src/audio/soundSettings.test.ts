import { describe, expect, it } from 'vitest';
import { setSoundOn, soundLabel, storedSoundOn } from './soundSettings';

/** A minimal `Storage` in memory. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

describe('sound settings', () => {
  it('start on', () => {
    expect(storedSoundOn(memoryStorage())).toBe(true);
    expect(storedSoundOn(null)).toBe(true);
  });

  it('are remembered', () => {
    const store = memoryStorage();
    setSoundOn(false, store);
    expect(storedSoundOn(store)).toBe(false);
    setSoundOn(true, store);
    expect(storedSoundOn(store)).toBe(true);
  });

  it('are shown as On or Off', () => {
    expect(soundLabel(true)).toBe('On');
    expect(soundLabel(false)).toBe('Off');
  });
});
