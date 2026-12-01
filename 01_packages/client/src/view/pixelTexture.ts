import * as THREE from 'three';
import type { TeamId } from '@altf1/shared';

type Draw = (ctx: CanvasRenderingContext2D, size: number) => void;

/**
 * Builds a tiny procedural texture with nearest-neighbour magnification so every texel
 * renders as a crisp square: the Krunker-style pixel look.
 * `repeat` textures (large surfaces like the ground) also get mipmaps, otherwise they shimmer in the distance.
 * Square unless `height` is given.
 */
function createPixelTexture(
  size: number,
  draw: Draw,
  repeat = false,
  height = size,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  draw(ctx, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.NearestMipmapLinearFilter;
  } else {
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
  }
  return texture;
}

/** 4×4 checkerboard of two colours. */
export function createCheckerTexture(size: number, colorA: string, colorB: string): THREE.Texture {
  return createPixelTexture(size, (ctx) => {
    const cell = size / 4;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? colorA : colorB;
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
  });
}

/** The sidewall bands: F1's full wets blue, intermediates green, softs red, mediums yellow. */
export const TYRE_BANDS = {
  wet: '#1e6fe0',
  intermediate: '#43b02a',
  soft: '#e10600',
  medium: '#f5c518',
} as const;

/** A car's colours: the body, a darker shade (the podium's figures) and the second colour. */
export interface Livery {
  readonly body: string;
  readonly shade: string;
  /** The second colour (nose tip, a front-wing flap); white if left out. */
  readonly accent?: string;
}

/** Car liveries: the local player is red, the bot blue, anything else (dev dummy) grey. */
export const LIVERIES = {
  red: { body: '#e10600', shade: '#b80500' },
  blue: { body: '#1f5fe0', shade: '#1747ad' },
  grey: { body: '#8a8a8a', shade: '#6e6e6e' },
} as const satisfies Record<string, Livery>;

/** Multiplayer liveries, by the server's livery index (lowest free one at join). */
export const PLAYER_LIVERIES: readonly Livery[] = [
  LIVERIES.red,
  LIVERIES.blue,
  { body: '#1fa84a', shade: '#17823a' }, // green
  { body: '#f2c200', shade: '#c79f00' }, // yellow
  { body: '#ff7a00', shade: '#d16300' }, // orange
  { body: '#8a3ffc', shade: '#6c2ed0' }, // purple
  { body: '#16c6d9', shade: '#109fae' }, // cyan
  { body: '#ff4fa3', shade: '#d63d86' }, // pink
];

/**
 * The single-player Grand Prix's team colours (owner: the teams' own): Mercedes silver and teal,
 * Ferrari red and yellow, Red Bull dark blue and red, McLaren papaya and black, Polimi blue and
 * white.
 */
export const TEAM_LIVERIES: Readonly<Record<TeamId, Livery>> = {
  mercedes: { body: '#c3c7cc', shade: '#9ea3a9', accent: '#00d2be' },
  ferrari: { body: '#dc0000', shade: '#b00000', accent: '#fff200' },
  redBull: { body: '#1b2a6b', shade: '#121d4d', accent: '#e10600' },
  mclaren: { body: '#ff8000', shade: '#d16a00', accent: '#151515' },
  polimi: { body: '#1d4f9c', shade: '#163d7a', accent: '#ffffff' },
};

/** Livery for a server livery index; wraps around past the last one. */
export function playerLivery(index: number): Livery {
  const n = PLAYER_LIVERIES.length;
  return PLAYER_LIVERIES[((index % n) + n) % n]!;
}

/** Seeded noise so procedural textures look the same on every load. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

function fillNoise(
  ctx: CanvasRenderingContext2D,
  size: number,
  palette: readonly string[],
  seed: number,
): void {
  const random = seededRandom(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      ctx.fillStyle = palette[Math.floor(random() * palette.length)]!;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

/** 3×5 pixel glyphs for sector boards (1 = lit). */
const GLYPHS: Record<string, readonly string[]> = {
  S: ['111', '100', '111', '001', '111'],
  A: ['111', '101', '111', '101', '101'],
  F: ['111', '100', '110', '100', '100'],
  E: ['111', '100', '110', '100', '111'],
  T: ['111', '010', '010', '010', '010'],
  Y: ['101', '101', '010', '010', '010'],
  C: ['111', '100', '100', '100', '111'],
  R: ['110', '101', '110', '101', '101'],
  ' ': ['000', '000', '000', '000', '000'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
};

/**
 * Sector board tile (16×8, repeats along the banner): yellow stripes top and bottom, `label`
 * (e.g. "S2") in white pixel glyphs on a dark background.
 */
export function createSectorBoardTexture(label: string): THREE.Texture {
  const width = 16;
  const texture = createPixelTexture(
    width,
    (ctx) => {
      ctx.fillStyle = '#14141c';
      ctx.fillRect(0, 0, width, 8);
      ctx.fillStyle = '#f5c518';
      ctx.fillRect(0, 0, width, 1);
      ctx.fillRect(0, 7, width, 1);
      ctx.fillStyle = '#ffffff';
      const textWidth = label.length * 4 - 1;
      [...label].forEach((char, i) => {
        GLYPHS[char]?.forEach((row, y) => {
          [...row].forEach((bit, x) => {
            if (bit === '1') ctx.fillRect((width - textWidth) / 2 + i * 4 + x, 2 + y, 1, 1);
          });
        });
      });
    },
    false,
    8,
  );
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

/** Grey concrete wall: plain blocks with a darker seam. */
export function createConcreteTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#9c9ca2', '#a3a3a9', '#97979d'], 19);
      ctx.fillStyle = '#7a7a80';
      ctx.fillRect(0, 0, 1, size);
      ctx.fillRect(0, size - 2, size, 2);
    },
    true,
  );
}

/** Wooden planks across the deck (V runs along the track): light and dark boards. */
export function createPlankTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      const boards = ['#8a6a48', '#7a5c3d', '#937252', '#6f5236'];
      for (let y = 0; y < size; y += 2) {
        ctx.fillStyle = boards[(y / 2) % boards.length]!;
        ctx.fillRect(0, y, size, 2);
      }
      sprinkle(ctx, size, '#5a412b', 0.04, 23);
    },
    true,
  );
}

/**
 * A puddle (wet track): a pale blob mirroring the sky (tint it with the sky's colour), a ragged
 * pixel edge, a few lighter glints and a darker rim; transparent outside the blob (use alphaTest).
 */
export function createPuddleTexture(size = 16): THREE.Texture {
  return createPixelTexture(size, (ctx) => {
    const random = seededRandom(43);
    const c = (size - 1) / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const r = Math.hypot((x - c) / c, (y - c) / c);
        const edge = 0.8 + random() * 0.2; // ragged outline
        if (r > edge) continue;
        const glint = random();
        ctx.fillStyle =
          r > edge - 0.18
            ? '#9aa1a8'
            : glint < 0.06
              ? '#ffffff'
              : glint < 0.5
                ? '#e2e6ea'
                : '#d3d8dd';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

/** Grandstand seats with a pixel crowd: rows of red seats and people in assorted colours. */
export function createCrowdTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      ctx.fillStyle = '#8e2b2e';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#b13a3c';
      for (let y = 0; y < size; y += 4) ctx.fillRect(0, y, size, 1);
      const random = seededRandom(37);
      const shirts = ['#e8836b', '#6cc1c9', '#f1c27d', '#9e6bd1', '#d9d9d9', '#4f7fd6'];
      for (let k = 0; k < 14; k++) {
        const x = Math.floor(random() * size);
        const y = 1 + 4 * Math.floor(random() * 4);
        ctx.fillStyle = shirts[k % shirts.length]!;
        ctx.fillRect(x, y, 1, 2);
        ctx.fillStyle = '#e0b48c';
        ctx.fillRect(x, y - 1, 1, 1);
      }
    },
    true,
  );
}

/** Grandstand roof: white with grey stripes. */
export function createRoofTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      ctx.fillStyle = '#f2f2f2';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#c9c9cc';
      for (let x = 0; x < size; x += 3) ctx.fillRect(x, 0, 1, size);
    },
    true,
  );
}

/** Pit garage front: grey frame, a dark roller door with slats, a red team stripe on top. */
export function createGarageTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#c9c9cc', '#c2c2c6'], 43);
      ctx.fillStyle = '#c8102e';
      ctx.fillRect(0, 0, size, 2);
      ctx.fillStyle = '#2e2f33';
      ctx.fillRect(2, 5, size - 4, size - 5);
      ctx.fillStyle = '#44464c';
      for (let y = 6; y < size; y += 2) ctx.fillRect(2, y, size - 4, 1);
    },
    true,
  );
}

/** Scatters single pixels of `color` over roughly `share` of the tile. */
function sprinkle(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: string,
  share: number,
  seed: number,
): void {
  const random = seededRandom(seed);
  ctx.fillStyle = color;
  for (let k = 0; k < Math.round(size * size * share); k++) {
    ctx.fillRect(Math.floor(random() * size), Math.floor(random() * size), 1, 1);
  }
}

/**
 * Riviera facade, one window bay per floor (repeat it every bay and every floor): a pastel wall,
 * a dark window with a light reflection, shutters either side and a white sill.
 */
export function createFacadeTexture(wall: string, shutter: string, size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, [wall], 71);
      sprinkle(ctx, size, '#00000014', 0.08, 73);
      ctx.fillStyle = shutter;
      ctx.fillRect(2, 4, 2, 8);
      ctx.fillRect(12, 4, 2, 8);
      ctx.fillStyle = '#2d3a46';
      ctx.fillRect(5, 4, 6, 8);
      ctx.fillStyle = '#6f8597';
      ctx.fillRect(5, 4, 2, 3);
      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(4, 12, 8, 1);
      ctx.fillStyle = '#00000022';
      ctx.fillRect(0, 15, size, 1);
    },
    true,
  );
}

/** Windows per side of a night facade texture: lit ones picked at random, repeating every 8. */
export const NIGHT_WINDOWS = 8;

/**
 * A facade at night (a night race): `NIGHT_WINDOWS` × `NIGHT_WINDOWS` bays and floors of dark
 * `wall`, about `share` of the windows lit in warm or cool white, the rest dark glass. Seeded.
 * Meant for an unlit material: the colours are the night's own.
 */
export function createNightFacadeTexture(wall: string, share: number, seed: number): THREE.Texture {
  const cell = 16;
  let state = seed;
  const random = (): number => (state = (state * 16807) % 2147483647) / 2147483647;
  const lights = ['#ffd98a', '#fff1c4', '#ffe7a8', '#d8e8ff'];
  return createPixelTexture(
    cell * NIGHT_WINDOWS,
    (ctx, size) => {
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, size, size);
      for (let row = 0; row < NIGHT_WINDOWS; row++) {
        for (let col = 0; col < NIGHT_WINDOWS; col++) {
          const lit = random() < share;
          ctx.fillStyle = lit ? lights[Math.floor(random() * lights.length)]! : '#141b28';
          ctx.fillRect(col * cell + 3, row * cell + 4, 10, 8);
        }
      }
    },
    true,
  );
}

/** Modern tower (the tall apartment blocks): blue-grey glass in bands, white floor slabs. */
export function createGlassFacadeTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#7f97a8', '#8aa3b4', '#7690a2'], 79);
      ctx.fillStyle = '#a9bfcd';
      ctx.fillRect(0, 3, size, 2);
      ctx.fillStyle = '#e9e9e4';
      ctx.fillRect(0, 13, size, 3);
      ctx.fillStyle = '#5e7383';
      ctx.fillRect(7, 0, 1, 13);
    },
    true,
  );
}

/** Town ground: pale stone paving with darker joints. */
export function createPavingTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#cfc7b6', '#d6cebd', '#c8c0ae'], 83);
      ctx.fillStyle = '#b3aa98';
      for (let i = 0; i < size; i += 8) {
        ctx.fillRect(0, i, size, 1);
        ctx.fillRect(i + (i % 16 === 0 ? 0 : 4), 0, 1, size);
      }
    },
    true,
  );
}

/** Mediterranean sea: deep blue with light glints. */
export function createSeaTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#1d6aa3', '#1a649b', '#2272ab'], 89);
      sprinkle(ctx, size, '#6fb3dd', 0.03, 97);
    },
    true,
  );
}

/** Swimming pool: bright blue with a darker lane line. */
export function createPoolTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#3fb5e6', '#45bdec', '#3aaedf'], 101);
      ctx.fillStyle = '#1f6f9c';
      ctx.fillRect(7, 0, 2, size);
    },
    true,
  );
}

/** Belle Époque facade (the Casino): cream stone, a tall round-arched window, pilasters, a cornice. */
export function createBelleEpoqueTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#efe0bf', '#ead9b4', '#f2e5c6'], 103);
      ctx.fillStyle = '#f8efd9';
      ctx.fillRect(0, 0, 2, size);
      ctx.fillRect(0, 1, size, 1);
      ctx.fillStyle = '#2c3640';
      ctx.fillRect(5, 5, 6, 9);
      ctx.fillRect(6, 4, 4, 1);
      ctx.fillStyle = '#c9b48a';
      ctx.fillRect(0, 15, size, 1);
    },
    true,
  );
}

/** Draws `text` in GLYPHS at (`left`, `top`), one pixel between letters, in the current fill. */
function drawGlyphs(ctx: CanvasRenderingContext2D, text: string, left: number, top: number): void {
  [...text].forEach((char, i) => {
    GLYPHS[char]?.forEach((row, y) => {
      [...row].forEach((bit, x) => {
        if (bit === '1') ctx.fillRect(left + i * 4 + x, top + y, 1, 1);
      });
    });
  });
}

/** The safety car's red, darker red, and its black. */
export const SAFETY_CAR_COLORS = { red: '#d0101a', shade: '#a80c14', black: '#16161a' } as const;

/**
 * The safety car's flanks (96×16, the owner's photo): red, a white flame sweeping back along the
 * door, `SAFETY CAR` in white over a black sill.
 */
export function createSafetyCarSideTexture(): THREE.Texture {
  const width = 96;
  return createPixelTexture(
    width,
    (ctx) => {
      const { red, shade, black } = SAFETY_CAR_COLORS;
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < width; x++) {
          ctx.fillStyle = (x * 7 + y * 3) % 11 === 0 ? shade : red;
          ctx.fillRect(x, y, 1, 1);
        }
      }
      // The white flame: a wedge from the rear wheel arch forward along the door, tapering.
      ctx.fillStyle = '#f4f4f6';
      for (let x = 0; x < 44; x++) {
        const thick = Math.max(1, Math.round(4 - x / 12));
        ctx.fillRect(width - 22 - x, 1 + Math.round(x / 14), 1, thick);
      }
      ctx.fillStyle = black;
      ctx.fillRect(0, 13, width, 3);
      ctx.fillStyle = '#f4f4f6';
      drawGlyphs(ctx, 'SAFETY CAR', 29, 7); // centred between the wheels
    },
    false,
    16,
  );
}

/** The safety car's number plate (48×8): `SAFETY CAR` in white on black. */
export function createSafetyCarPlateTexture(): THREE.Texture {
  return createPixelTexture(
    48,
    (ctx) => {
      ctx.fillStyle = SAFETY_CAR_COLORS.black;
      ctx.fillRect(0, 0, 48, 8);
      ctx.fillStyle = '#f4f4f6';
      drawGlyphs(ctx, 'SAFETY CAR', 4, 1);
    },
    false,
    8,
  );
}

/**
 * Baku's old town stone (the Maiden Tower, the Icherisheher walls): honey limestone in ashlar
 * courses, each block a slightly different shade, darker joints.
 */
export function createLimestoneTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#d8bd8a', '#d2b582', '#dcc394', '#cdb07c'], 113);
      sprinkle(ctx, size, '#a88a5a40', 0.1, 117);
      ctx.fillStyle = '#a58758';
      for (let y = 0; y < size; y += 4) {
        ctx.fillRect(0, y, size, 1);
        for (let x = (y / 4) % 2 === 0 ? 0 : 3; x < size; x += 6) ctx.fillRect(x, y, 1, 4);
      }
    },
    true,
  );
}

/** The Flame Towers' glass: deep blue panes, their steel frame in thin light lines. */
export function createFlameGlassTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#2f5d8c', '#356694', '#2a5583', '#3c6f9e'], 127);
      sprinkle(ctx, size, '#9cc3e655', 0.05, 131);
      ctx.fillStyle = '#9fb4c6';
      ctx.fillRect(0, 0, size, 1);
      ctx.fillRect(0, 8, size, 1);
      ctx.fillRect(0, 0, 1, size);
      ctx.fillRect(8, 0, 1, size);
    },
    true,
  );
}

/**
 * An Azerbaijani carpet (the Carpet Museum's rolled-carpet walls): a red field, a navy border with
 * a cream line, a diamond medallion.
 */
export function createCarpetTexture(size = 16): THREE.Texture {
  return createPixelTexture(
    size,
    (ctx) => {
      fillNoise(ctx, size, ['#a3242c', '#9a2029', '#a82a31'], 137);
      ctx.fillStyle = '#1f2f5a';
      ctx.fillRect(0, 0, size, 3);
      ctx.fillRect(0, 13, size, 3);
      ctx.fillStyle = '#e9dcc0';
      ctx.fillRect(0, 3, size, 1);
      ctx.fillRect(0, 12, size, 1);
      // The medallion: a diamond of navy round a cream heart.
      for (let d = 0; d <= 3; d++) {
        ctx.fillStyle = d === 0 ? '#e9dcc0' : d === 3 ? '#e0a23a' : '#1f2f5a';
        ctx.fillRect(8 - d, 8 - (3 - d), 1, 1 + 2 * (3 - d));
        ctx.fillRect(7 + d, 8 - (3 - d), 1, 1 + 2 * (3 - d));
      }
    },
    true,
  );
}
