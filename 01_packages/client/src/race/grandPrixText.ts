import {
  GRAND_PRIX,
  requiredStops,
  TICK_RATE,
  type CarId,
  type GrandPrixInfo,
  type LapState,
  type RaceStanding,
} from '@altf1/shared';
import { defaultLapName, formatDelta, formatLapTime } from '../view/hud/format';
import type { GrandPrixContent, GrandPrixRow, PitBadge } from '../view/hud/GrandPrixPanel';
import { LIVERIES, type Livery } from '../view/pixelTexture';

/**
 * How a driver of a Grand Prix is shown: name and car colours (online: the player's nickname and
 * livery; single player: the team's driver or the player, in the team's colours).
 */
export interface DriverLook {
  readonly id: CarId;
  readonly name: string;
  readonly livery: Livery;
}

/**
 * The Grand Prix panel for player `ownId` (`drivers`: how everyone is shown), by phase: the drivers (arrival order in the lobby, then
 * the qualifying order, which becomes the starting grid, then the race order with the gaps) and
 * what this player can do or is waiting for. The manager's keys: Enter (start, end qualifying,
 * end the race), 1/2/3 (race laps), on the grid 4 then ←/→ and Enter (any other distance:
 * `customLaps`, the manager's choice so far, null until 4); in the lobby of a track that offers
 * the rain (`canRain`), 1/2 (dry, rain). `pits`: the drivers in the pit lane now (PIT, BOX while
 * stopped), shown beside them in qualifying and the race; in a race with mandatory pit stops each
 * driver's stops made / required. The title says RAIN in a wet GP (and DRY in such a lobby).
 */
export function grandPrixContent(
  info: GrandPrixInfo,
  drivers: readonly DriverLook[],
  ownId: CarId,
  pits: ReadonlyMap<CarId, PitBadge> = new Map(),
  canRain = false,
  customLaps: number | null = null,
): GrandPrixContent {
  const content = phaseContent(info, drivers, ownId, pits, canRain, customLaps);
  const weather =
    info.weather === 'rain'
      ? ' · RAIN'
      : info.weather === 'variable'
        ? ' · VARIABLE'
        : canRain && info.phase === 'lobby'
          ? ' · DRY'
          : '';
  return leftOut(info, ownId) ? content : { ...content, title: content.title + weather };
}

/** Pressed play again too late: the new GP started without player `ownId`. */
function leftOut(info: GrandPrixInfo, ownId: CarId): boolean {
  return info.phase !== 'lobby' && info.phase !== 'results' && !info.drivers.includes(ownId);
}

function phaseContent(
  info: GrandPrixInfo,
  drivers: readonly DriverLook[],
  ownId: CarId,
  pits: ReadonlyMap<CarId, PitBadge>,
  canRain: boolean,
  customLaps: number | null,
): GrandPrixContent {
  const byId = new Map(drivers.map((d) => [d.id, d]));
  const pitOf = (id: CarId) => {
    const badge = pits.get(id);
    return badge ? { pit: badge } : {};
  };
  // The session's fastest lap: purple stopwatch and time beside its driver.
  const fastest = fastestLap(
    info.phase === 'race' || info.phase === 'results' ? info.race : info.qualifying,
  );
  const fastestOf = (id: CarId) =>
    fastest?.id === id ? { fastest: formatLapTime(fastest.best) } : {};
  const row = (id: CarId, name: string, note: string): GrandPrixRow[] => {
    const driver = byId.get(id);
    if (!driver) return [];
    return [
      {
        name,
        color: driver.livery.body,
        note,
        own: id === ownId,
        ...pitOf(id),
        ...fastestOf(id),
      },
    ];
  };
  const isManager = info.manager === ownId;
  const manager = (info.manager !== null && byId.get(info.manager)?.name) || 'the manager';
  if (leftOut(info, ownId)) {
    return {
      title: 'GRAND PRIX · IN PROGRESS',
      rows: [],
      hint: 'The new GP started without you — Esc: back to the start',
    };
  }
  const time = (best: number | null): string => (best === null ? 'no time' : formatLapTime(best));

  switch (info.phase) {
    case 'lobby':
      return {
        title: 'GRAND PRIX · WAITING',
        rows: info.drivers.flatMap((id) =>
          row(id, byId.get(id)?.name ?? '', id === info.manager ? 'manager' : ''),
        ),
        hint: isManager
          ? `You are the GP manager — ${canRain ? '1: dry · 2: rain · 3: variable · ' : ''}Enter: start the GP`
          : info.manager === null
            ? 'Waiting for a driver: the next one in is the manager'
            : `Waiting for ${manager} to start the GP`,
      };
    case 'qualifying': {
      const own = info.qualifying.find((entry) => entry.id === ownId);
      const done = own?.done ? 'Your laps are done — watching the others' : '';
      return {
        title: 'GRAND PRIX · QUALIFYING',
        rows: info.qualifying.flatMap((entry, i) => {
          const lap = entry.done ? 'done' : `Q${entry.laps + 1}`;
          const name = byId.get(entry.id)?.name ?? '';
          return row(entry.id, `${i + 1}  ${name}`, `${time(entry.best)} · ${lap}`);
        }),
        hint: isManager
          ? [done, 'Enter: end qualifying now'].filter(Boolean).join(' — ')
          : done || 'Three timed laps, Q1 to Q3: the best one counts',
      };
    }
    case 'grid': {
      const choices = GRAND_PRIX.raceLaps.map((laps, i) => `${i + 1}: ${laps} laps`).join(' · ');
      return {
        title: 'GRAND PRIX · STARTING GRID',
        rows: info.qualifying.flatMap((entry, i) =>
          row(entry.id, `P${i + 1}  ${byId.get(entry.id)?.name ?? ''}`, time(entry.best)),
        ),
        hint: !isManager
          ? `Waiting for ${manager} to start the race`
          : customLaps === null
            ? `Start the race — ${choices} · 4: other`
            : [`Race over ◀ ${customLaps} laps ▶ (←/→)`, stopsNote(customLaps)]
                .filter(Boolean)
                .join(' · ') + ' — Enter: start',
      };
    }
    case 'race':
    case 'results': {
      const required = requiredStops(info.raceLaps!);
      const stopsOf = (stops: number) =>
        required > 0 ? { stops: { text: `${stops}/${required}`, short: stops < required } } : {};
      const own = info.race.find((standing) => standing.id === ownId);
      const done = own?.status === 'finished' ? 'Finished — watching the others' : '';
      // A driver who left is no longer in `drivers`: drawn grey, by the name the server kept.
      const rows = info.race.map((standing, i) => {
        const driver = byId.get(standing.id);
        return {
          name: `${i + 1}  ${standing.name}`,
          color: (driver?.livery ?? LIVERIES.grey).body,
          note: [
            raceNote(standing, i, info.raceLaps!),
            // Times all four wheels left the track, out of the free ones.
            info.phase === 'race' && standing.trackLimits
              ? `TL ${standing.trackLimits}/${GRAND_PRIX.penalties.freeTrackLimits}`
              : '',
            // Time penalties (safety car, R, track limits): told live, in the time at the flag.
            info.phase === 'race' && standing.timePenalty
              ? `+${Math.round(standing.timePenalty / TICK_RATE)}s PEN`
              : '',
          ]
            .filter(Boolean)
            .join(' · '),
          own: standing.id === ownId,
          ...(info.phase === 'race' && pitOf(standing.id)),
          ...(standing.status !== 'dnf' && stopsOf(standing.stops)),
          ...fastestOf(standing.id),
        };
      });
      if (info.phase === 'results') return { title: 'GRAND PRIX · RESULTS', rows, hint: '' };
      const rule = stopsNote(info.raceLaps!);
      const safetyCar = info.safetyCar && info.safetyCar.phase !== 'restart' ? ' · SAFETY CAR' : '';
      return {
        title: `GRAND PRIX · RACE · ${info.raceLaps} LAPS${safetyCar}`,
        rows,
        hint: [done, rule, isManager ? 'Enter: end the race now' : ''].filter(Boolean).join(' — '),
      };
    }
  }
}

/**
 * The mandatory pit stops of a race over `laps` laps, as `2 mandatory pit stops (+25 s each one
 * missing)`; empty when none is required.
 */
export function stopsNote(laps: number): string {
  const required = requiredStops(laps);
  if (required === 0) return '';
  const plural = required > 1 ? 's' : '';
  const penalty = GRAND_PRIX.pitRule.penaltySeconds;
  return `${required} mandatory pit stop${plural} (+${penalty} s each one missing)`;
}

/**
 * The fastest lap among `entries` (qualifying or the race, valid laps only): the first in their
 * order with the lowest time; null while nobody has one.
 */
export function fastestLap(
  entries: readonly { readonly id: CarId; readonly best: number | null }[],
): { readonly id: CarId; readonly best: number } | null {
  let fastest: { id: CarId; best: number } | null = null;
  for (const { id, best } of entries) {
    if (best !== null && (fastest === null || best < fastest.best)) fastest = { id, best };
  }
  return fastest;
}

/**
 * A race line's note: DNF; the leader's lap (or race time once finished); the others' gap to the
 * leader, or the laps they are down.
 */
export function raceNote(standing: RaceStanding, position: number, raceLaps: number): string {
  if (standing.status === 'dnf') return 'DNF';
  if (position === 0) {
    return standing.time !== null
      ? formatLapTime(standing.time)
      : `LAP ${Math.min(standing.laps + 1, raceLaps)}/${raceLaps}`;
  }
  if (standing.lapsBehind > 0) {
    return `+${standing.lapsBehind} LAP${standing.lapsBehind > 1 ? 'S' : ''}`;
  }
  return standing.gap === null ? '' : formatDelta(standing.gap);
}

/**
 * Whether the chequered flag is out (its marshal at the line): in the race, from the first driver
 * on the last lap, until the results.
 */
export function chequeredFlag(info: GrandPrixInfo): boolean {
  if (info.phase !== 'race' || info.raceLaps === null) return false;
  const last = info.raceLaps - 1;
  return info.race.some((standing) => standing.status !== 'dnf' && standing.laps >= last);
}

/**
 * How the HUD names player `ownId`'s lap: Q1–Q3 in qualifying, position and lap in the race
 * (`P2/6 · LAP 3/8`, lap 1 from the grid on), else the usual `OUT LAP` / `LAP n`.
 */
export function lapName(info: GrandPrixInfo, ownId: CarId): (timing: LapState) => string {
  if (info.phase === 'qualifying') {
    return (timing) => (timing.lapStartTick === null ? 'OUT LAP' : `Q${timing.laps + 1}`);
  }
  if (info.phase === 'race') {
    const laps = info.raceLaps!;
    const position = info.race.findIndex((standing) => standing.id === ownId) + 1;
    return (timing) =>
      `P${position}/${info.race.length} · LAP ${Math.min(timing.laps + 1, laps)}/${laps}`;
  }
  return defaultLapName;
}
