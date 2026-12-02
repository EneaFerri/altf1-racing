import type { TrackDefinition } from '../types';
import { BAKU } from './baku';
import { BARCELONA } from './barcelona';
import { JEDDAH } from './jeddah';
import { LAS_VEGAS } from './lasVegas';
import { LUSAIL } from './lusail';
import { MEXICO } from './mexico';
import { MIAMI } from './miami';
import { MONACO } from './monaco';
import { MONZA } from './monza';
import { SAO_PAULO } from './saoPaulo';
import { SILVERSTONE } from './silverstone';
import { SINGAPORE } from './singapore';
import { SPA } from './spa';

export * from './baku';
export * from './barcelona';
export * from './jeddah';
export * from './lasVegas';
export * from './lusail';
export * from './mexico';
export * from './miami';
export * from './monaco';
export * from './monza';
export * from './saoPaulo';
export * from './silverstone';
export * from './singapore';
export * from './spa';
export * from './testTrack';

/**
 * The game's circuits, the real F1 ones, in menu order: offered in every mode, single player and
 * online (one room list on the server), and drawn with a starting grid. Add a new circuit here
 * (01_docs/circuits.md). Monaco, São Paulo, Baku and Spa-Francorchamps have their real heights, Miami its chicane's crest (Phase 3,
 * 01_docs/elevation.md). The Test Ring (`TEST_TRACK`) is only the tests' fixture, never offered.
 */
export const GP_TRACKS: readonly TrackDefinition[] = [
  MONZA,
  BARCELONA,
  MONACO,
  MEXICO,
  SINGAPORE,
  LAS_VEGAS,
  SAO_PAULO,
  BAKU,
  JEDDAH,
  LUSAIL,
  SPA,
  SILVERSTONE,
  MIAMI,
];
