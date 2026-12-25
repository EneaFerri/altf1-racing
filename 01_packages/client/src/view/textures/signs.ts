import * as THREE from 'three';
import type { Solid } from '../scenery/props/solids';
import { qualitySettings } from '../quality';

/**
 * The painted boards of the circuits' props (`sign` solids: Piacenza's shop signs), each drawn once
 * into sheets of `COLUMNS` × `ROWS` boards: a street of shops in a few draw calls.
 */

export type Sign = Extract<Solid, { kind: 'sign' }>;

/** A sheet's boards across and down, its side (px at full quality), the board's edge left out (px). */
const COLUMNS = 4;
const ROWS = 42;
const SHEET = 2048;
const MARGIN = 2;

/** A board's place: its sheet, and the part of it to draw (v up). */
export interface SignSpot {
  readonly sheet: number;
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
}

/** What a board looks like: two of the same share a place. */
const lookOf = ({ text, ink, board, serif, size }: Sign): string =>
  [text, ink, board, serif ? 'serif' : '', size.map((s) => s.toFixed(1))].join('|');

/** Where each of `signs` is on the sheets, and one sign for each place, in order. Pure. */
export function signSpots(signs: readonly Sign[]): {
  readonly spots: readonly SignSpot[];
  readonly drawn: readonly Sign[];
} {
  const places = new Map<string, number>();
  const drawn: Sign[] = [];
  const spots = signs.map((sign): SignSpot => {
    const key = lookOf(sign);
    const k = places.get(key) ?? drawn.push(sign) - 1;
    places.set(key, k);
    const cell = k % (COLUMNS * ROWS);
    const [col, row] = [cell % COLUMNS, Math.floor(cell / COLUMNS)];
    const [du, dv] = [MARGIN / SHEET, MARGIN / SHEET];
    return {
      sheet: Math.floor(k / (COLUMNS * ROWS)),
      u0: col / COLUMNS + du,
      u1: (col + 1) / COLUMNS - du,
      v0: 1 - (row + 1) / ROWS + dv,
      v1: 1 - row / ROWS - dv,
    };
  });
  return { spots, drawn };
}

/** The sheets of `drawn`, as textures. */
export function signSheets(drawn: readonly Sign[]): THREE.Texture[] {
  const side = SHEET * qualitySettings().textureScale;
  const each = COLUMNS * ROWS;
  return Array.from({ length: Math.ceil(drawn.length / each) }, (_, s) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const context = canvas.getContext('2d')!;
    drawn.slice(s * each, (s + 1) * each).forEach((sign, k) => {
      const [w, h] = [side / COLUMNS, side / ROWS];
      drawSign(context, sign, (k % COLUMNS) * w, Math.floor(k / COLUMNS) * h, w, h);
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  });
}

/** One board filling w × h px at (x, y): its name as big as it fits, in the board's own proportions. */
function drawSign(
  context: CanvasRenderingContext2D,
  sign: Sign,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  // In centimetres of the real board.
  const [wide, high] = [sign.size[0] * 100, sign.size[1] * 100];
  context.save();
  context.fillStyle = sign.board;
  context.fillRect(x, y, w, h);
  context.translate(x, y);
  context.scale(w / wide, h / high);
  const font = (size: number): string =>
    sign.serif
      ? `italic 600 ${size}px Georgia, serif`
      : `700 ${size}px Helvetica, Arial, sans-serif`;
  let size = high * 0.7;
  context.font = font(size);
  const length = context.measureText(sign.text).width;
  size *= Math.min(1, (wide * 0.92) / length);
  context.font = font(size);
  context.fillStyle = sign.ink;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(sign.text, wide / 2, high * 0.53);
  context.restore();
}
