/**
 * The sound on or off (A.1, 01_docs/audio.md): switched on the start screen and with M while
 * racing; the loudness is the device's own. Kept in the browser (`localStorage`), like the
 * graphics quality.
 */
const STORAGE_KEY = 'altf1.sound';

/** The browser's storage, or null where it is blocked (a private window, site data off). */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The stored choice: on unless the player switched it off. */
export function storedSoundOn(store: Storage | null = storage()): boolean {
  try {
    return store?.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

let current: boolean | null = null;

/** The choice in use: the stored one, or the one just made. */
export function soundOn(): boolean {
  current ??= storedSoundOn();
  return current;
}

/** Remembers the choice (kept only for this page where the storage is blocked). */
export function setSoundOn(on: boolean, store: Storage | null = storage()): void {
  current = on;
  try {
    store?.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Blocked storage: the choice lasts until the page reloads.
  }
}

/** How the start screen and the race's badge show it. */
export function soundLabel(on: boolean): string {
  return on ? 'On' : 'Off';
}
