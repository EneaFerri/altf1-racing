import { describe, expect, it } from 'vitest';
import { graphicsQuality, otherQuality, setGraphicsQuality } from './quality';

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

describe('graphics quality', () => {
  it('is High until the player picks another', () => {
    expect(graphicsQuality(memoryStorage())).toBe('high');
    expect(graphicsQuality(null)).toBe('high');
  });

  it('remembers the choice', () => {
    const store = memoryStorage();
    setGraphicsQuality('balanced', store);
    expect(graphicsQuality(store)).toBe('balanced');
  });

  it('survives a storage that throws', () => {
    const blocked = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as Storage;
    expect(() => setGraphicsQuality('balanced', blocked)).not.toThrow();
    expect(graphicsQuality(blocked)).toBe('high');
  });

  it('switches between the two', () => {
    expect(otherQuality('high')).toBe('balanced');
    expect(otherQuality('balanced')).toBe('high');
  });
});
