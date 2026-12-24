import type { CircuitProps, Mural, PaintBand } from './solids';

/**
 * Jeddah's paint, read off aerial photographs (January 2026): white and black kerbs, and the
 * run-offs' murals, each in its own colours out to the wall. Plain patterns after the real ones, not
 * copies of their drawings. Its landmarks are the theme's own (`themes/jeddah.ts`).
 */

/** The real lap (m): the murals' places are metres along it from the line. */
const LAP = 6164;

const mural = (
  side: Mural['side'],
  from: number,
  to: number,
  bands: readonly PaintBand[],
  repeat = 24,
): Mural => ({ side, from: from / LAP, to: to / LAP, bands, repeat });

const WHITE = '#dededa';
const CREAM = '#d9cda8';
const PURPLE = '#8570b2';
const PINK = '#f48a9f';
const TEAL = '#1f4c57';

export const JEDDAH_PROPS: CircuitProps = {
  finishes: {},
  kerbs: ['#f4f4f2', '#17181b'],
  kerbBlock: 2,
  murals: [
    // Turn 1's island in waves, the run-offs of turns 1 and 2.
    mural('left', 436, 500, [
      { to: 4, color: '#3d6076', alt: WHITE, pattern: 'stripes', size: 2, slant: 0.8 },
    ]),
    mural('right', 440, 489, [{ to: 36, color: TEAL, alt: WHITE, pattern: 'diamonds', size: 24 }]),
    mural('right', 489, 575, [
      { to: 1.5, color: PURPLE },
      { to: 4, color: CREAM, alt: PURPLE, pattern: 'stripes', size: 6, slant: 1.6 },
      { to: 12, color: PURPLE },
    ]),
    mural('left', 510, 538, [
      { to: 14, color: PINK, alt: '#6c4c8c', pattern: 'diamonds', size: 12 },
    ]),
    mural('left', 538, 558, [
      { to: 14, color: WHITE, alt: '#3a6f88', pattern: 'stripes', size: 2 },
    ]),
    mural('left', 558, 616, [{ to: 14, color: '#2a608a' }]),
    // Turn 4.
    mural('right', 970, 1088, [
      { to: 9, color: PURPLE, alt: CREAM, pattern: 'diamonds', size: 12 },
      { to: 15, color: '#3a6190', alt: '#7f9fc4', pattern: 'stripes', size: 6, slant: 1 },
      { to: 36, color: '#d9808f', alt: '#4b2a35', pattern: 'diamonds', size: 12 },
    ]),
    // Turn 6, sand-coloured; turns 7 and 8–9.
    mural('right', 1262, 1510, [
      { to: 36, color: '#cdbf92', alt: '#b59f66', pattern: 'diamonds', size: 24 },
    ]),
    mural('left', 1428, 1567, [
      { to: 14, color: PURPLE, alt: WHITE, pattern: 'diamonds', size: 12 },
      { to: 28, color: PURPLE, alt: CREAM, pattern: 'stripes', size: 12, slant: 0.6 },
    ]),
    mural('left', 1567, 1725, [
      { to: 28, color: PINK, alt: CREAM, pattern: 'stripes', size: 12, slant: 0.7 },
    ]),
    // Turn 10.
    mural('right', 1665, 1738, [
      { to: 20, color: PURPLE, alt: WHITE, pattern: 'diamonds', size: 24 },
    ]),
    mural('right', 1738, 1756, [
      { to: 20, color: '#f0cf84', alt: PINK, pattern: 'diamonds', size: 12 },
    ]),
    mural('right', 1756, 1802, [
      { to: 20, color: '#26232b', alt: PINK, pattern: 'stripes', size: 4 },
    ]),
    mural('right', 1802, 1880, [{ to: 20, color: '#a3465a' }]),
    // Turn 13, in waves of blue, lilac and pink.
    mural('right', 2318, 2466, [
      { to: 9, color: '#8f98d0', alt: PINK, pattern: 'stripes', size: 6, slant: 0.5 },
      { to: 36, color: '#3f5ca8', alt: '#c3b2dc', pattern: 'stripes', size: 6, slant: -0.5 },
    ]),
    // The Corniche's bay.
    mural('right', 2630, 2915, [
      { to: 1.4, color: '#bde4e0' },
      { to: 5.5, color: '#bde4e0', alt: '#3b8a9c', pattern: 'diamonds', size: 8 },
      { to: 7, color: '#bde4e0' },
    ]),
    // Turns 15 and 16.
    mural('left', 3055, 3156, [
      { to: 9, color: '#f6aeb0' },
      { to: 17, color: '#f4c56c', alt: '#3d5f9c', pattern: 'diamonds', size: 8 },
      { to: 36, color: '#3d5f9c' },
    ]),
    mural('left', 3156, 3205, [
      { to: 36, color: '#f8da6c', alt: CREAM, pattern: 'stripes', size: 12, slant: 0.4 },
    ]),
    mural('right', 3105, 3185, [
      { to: 14, color: '#5f8cba', alt: WHITE, pattern: 'stripes', size: 3, slant: 0.7 },
    ]),
    // The bay before turn 20.
    mural('left', 3662, 3782, [
      { to: 1, color: '#3a3a3c' },
      { to: 6, color: '#92243a', alt: WHITE, pattern: 'stripes', size: 4, slant: -0.6 },
    ]),
    // Turn 22's blue.
    mural('right', 4252, 4350, [{ to: 36, color: '#2a62bd' }]),
    mural('right', 4350, 4385, [{ to: 36, color: '#45a6dc' }]),
    // The last corner.
    mural('right', 5490, 5588, [
      { to: 36, color: TEAL, alt: '#e9e6dc', pattern: 'stripes', size: 6 },
    ]),
    // Between the road and the pit lane's entry.
    mural('left', 5925, 5963, [{ to: 10, color: '#e4504a' }]),
    mural('left', 5963, 6050, [
      { to: 10, color: CREAM, alt: '#6f7fc4', pattern: 'diamonds', size: 8 },
    ]),
  ],
  build: () => ({ props: [], covers: [] }),
};
