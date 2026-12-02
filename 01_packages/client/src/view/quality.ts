/**
 * The graphics quality the player picks on the start screen (like the macOS app's): High draws at
 * the display's full resolution with antialiasing and the textures at their full size; Balanced at
 * one pixel per CSS pixel, without antialiasing, textures at half size, the cars with fewer segments and at most 60 frames a
 * second. Kept in the browser (`localStorage`) and applied when a race starts.
 * See 01_docs/architecture.md#graphics-quality.
 */
export type GraphicsQuality = 'high' | 'balanced';

export interface QualitySettings {
  /** Device pixels per CSS pixel; `device`: the display's own (at most 2). */
  readonly pixelRatio: 'device' | 1;
  readonly antialias: boolean;
  /** Anisotropic filtering of the surfaces' textures (clamped to the GPU's maximum). */
  readonly anisotropy: number;
  /** The textures' size, as a share of their full size (`view/textures`). */
  readonly textureScale: 1 | 0.5;
  /** At most this many frames drawn a second (the simulation's ticks never change); null: the display's rate. */
  readonly maxFps: number | null;
  /** The cars' curves (lofts, wheels, halo), as a share of their full segment count (`view/car`). */
  readonly carDetail: 1 | 0.5;
}

export const QUALITY_SETTINGS: Readonly<Record<GraphicsQuality, QualitySettings>> = {
  high: {
    pixelRatio: 'device',
    antialias: true,
    anisotropy: 8,
    textureScale: 1,
    maxFps: null,
    carDetail: 1,
  },
  balanced: {
    pixelRatio: 1,
    antialias: false,
    anisotropy: 2,
    textureScale: 0.5,
    maxFps: 60,
    carDetail: 0.5,
  },
};

export const QUALITY_NAMES: Readonly<Record<GraphicsQuality, string>> = {
  high: 'High',
  balanced: 'Balanced',
};

const STORAGE_KEY = 'altf1.graphicsQuality';

/** The browser's storage, or null where it is blocked (a private window, site data off). */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The quality chosen (High until the player picks another). */
export function graphicsQuality(store: Storage | null = storage()): GraphicsQuality {
  try {
    return store?.getItem(STORAGE_KEY) === 'balanced' ? 'balanced' : 'high';
  } catch {
    return 'high';
  }
}

/** Remembers the player's choice (kept only for this page where the storage is blocked). */
export function setGraphicsQuality(
  quality: GraphicsQuality,
  store: Storage | null = storage(),
): void {
  current = quality;
  try {
    store?.setItem(STORAGE_KEY, quality);
  } catch {
    // Blocked storage: the choice lasts until the page reloads.
  }
}

let current: GraphicsQuality | null = null;

/** The quality in use: the stored one, or the one just picked. */
export function currentQuality(): GraphicsQuality {
  current ??= graphicsQuality();
  return current;
}

/** The settings of the quality in use. */
export function qualitySettings(): QualitySettings {
  return QUALITY_SETTINGS[currentQuality()];
}

/** The other quality: the start screen's row switches between the two. */
export function otherQuality(quality: GraphicsQuality): GraphicsQuality {
  return quality === 'high' ? 'balanced' : 'high';
}
