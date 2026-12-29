import type { TrackDefinition } from '../types';
import { AUSTIN } from './austin';
import { BAKU } from './baku';
import { BARCELONA } from './barcelona';
import { CITTA_STUDI } from './cittaStudi';
import { HUNGARORING } from './hungaroring';
import { JEDDAH } from './jeddah';
import { LAS_VEGAS } from './lasVegas';
import { LUSAIL } from './lusail';
import { MADRID } from './madrid';
import { MELBOURNE } from './melbourne';
import { MEXICO } from './mexico';
import { MIAMI } from './miami';
import { MONACO } from './monaco';
import { MONTREAL } from './montreal';
import { MONZA } from './monza';
import { PIACENZA } from './piacenza';
import { SAKHIR } from './sakhir';
import { SAO_PAULO } from './saoPaulo';
import { SEPANG } from './sepang';
import { SHANGHAI } from './shanghai';
import { SILVERSTONE } from './silverstone';
import { SINGAPORE } from './singapore';
import { SPA } from './spa';
import { SPIELBERG } from './spielberg';
import { SUZUKA } from './suzuka';
import { YAS_MARINA } from './yasMarina';
import { ZANDVOORT } from './zandvoort';

export * from './austin';
export * from './baku';
export * from './barcelona';
export * from './cittaStudi';
export * from './hungaroring';
export * from './jeddah';
export * from './lasVegas';
export * from './lusail';
export * from './madrid';
export * from './melbourne';
export * from './mexico';
export * from './miami';
export * from './monaco';
export * from './montreal';
export * from './monza';
export * from './piacenza';
export * from './sakhir';
export * from './saoPaulo';
export * from './sepang';
export * from './shanghai';
export * from './silverstone';
export * from './singapore';
export * from './spa';
export * from './spielberg';
export * from './suzuka';
export * from './testTrack';
export * from './yasMarina';
export * from './zandvoort';

/**
 * The game's circuits, the real F1 ones and two of our own (Piacenza and Città Studi, on the towns' real streets), in menu order: offered in every mode, single player and
 * online (one room list on the server), and drawn with a starting grid. Add a new circuit here
 * (01_docs/circuits.md). Those with real heights, and Miami's crest: 01_docs/elevation.md. The Test Ring (`TEST_TRACK`) is only the tests' fixture, never offered.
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
  MELBOURNE,
  SHANGHAI,
  SUZUKA,
  SAKHIR,
  SEPANG,
  MONTREAL,
  SPIELBERG,
  HUNGARORING,
  ZANDVOORT,
  MADRID,
  AUSTIN,
  YAS_MARINA,
  PIACENZA,
  CITTA_STUDI,
];
