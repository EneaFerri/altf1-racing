import {
  buildTrack,
  findCar,
  NEUTRAL_INPUT,
  SAFETY_CAR_ID,
  yellowSectors,
  onlineSimContext,
  TICK_RATE,
  GP_TRACKS,
  type InputCommand,
  type OnlineMode,
  type PlayerInfo,
  type ServerMessage,
  type TrackDefinition,
} from '@altf1/shared';
import { CarAudio } from '../audio/CarAudio';
import { KeyboardController } from '../controller/KeyboardController';
import { GameLoop } from '../core/GameLoop';
import { CAMERA_PARAMS } from '../view/cameras/params';
import { DebugOverlay } from '../view/hud/DebugOverlay';
import { Hud } from '../view/hud/Hud';
import { Minimap } from '../view/hud/Minimap';
import { playerLivery } from '../view/pixelTexture';
import { SceneView } from '../view/SceneView';
import type { TrackTheme } from '../view/themes/theme';
import type { NetClient } from './NetClient';
import { OnlineGrandPrix } from './OnlineGrandPrix';
import { Predictor, type Snapshot } from './Predictor';
import { qualitySettings } from '../view/quality';

export type Entered = Extract<ServerMessage, { type: 'entered' }>;

/** A `ping` goes out every this many ticks (once a second). */
const PING_EVERY_TICKS = TICK_RATE;

/** A track by the name the server uses; null if this game doesn't know it. */
export function trackByName(name: string): TrackDefinition | null {
  return GP_TRACKS.find((track) => track.name === name) ?? null;
}

/**
 * The online race: sends this player's input every tick and draws the room as predicted from the
 * server's snapshots, so the own car responds at once. See 01_docs/multiplayer.md#online-race.
 */
export class OnlineGame {
  private readonly playerId: string;
  private readonly controller = new KeyboardController();
  private readonly audio = new CarAudio(this.controller);
  private readonly predictor: Predictor;
  private readonly view: SceneView;
  private readonly hud = new Hud();
  private readonly minimap: Minimap;
  /** F3 telemetry; none in a Grand Prix, where its corner belongs to the race panel. */
  private readonly debugOverlay: DebugOverlay | null;
  /** Grand Prix only: panel, lights, the manager's keys, spectating. */
  private readonly grandPrix: OnlineGrandPrix | null;
  private lastInput: InputCommand = NEUTRAL_INPUT;
  /** `seq` of the next input sent; one per tick. */
  private nextSeq = 0;
  /**
   * The newest snapshot not yet applied. On a poor connection several arrive at once: only the
   * newest is replayed (each replay re-runs every tick the server hasn't seen), once per tick.
   */
  private snapshot: Snapshot | null = null;
  /** Last measured round trip (ms); null before the first pong. */
  private rttMs: number | null = null;
  private readonly loop = new GameLoop({
    tick: () => this.tick(),
    render: (alpha, frameSeconds) => this.render(alpha, frameSeconds),
  });

  /** `entered`: the server's answer to entering the room of `mode` on `track`. */
  constructor(
    private readonly client: NetClient,
    playerId: string,
    entered: Entered,
    mode: OnlineMode,
    track: TrackDefinition,
    theme: TrackTheme,
  ) {
    this.playerId = playerId;
    // Only the Grand Prix drives the pit lane (Phase 4), like the server's room.
    const built = buildTrack(track, { pitLane: mode === 'grandPrix' });
    this.predictor = new Predictor(playerId, onlineSimContext(built));
    this.grandPrix =
      mode === 'grandPrix'
        ? new OnlineGrandPrix(
            client,
            playerId,
            this.predictor,
            this.hud,
            this.controller,
            {
              markPitBox: (box) => this.view.markPitBox(box),
              showFlagMarshal: (on) => this.view.showFlagMarshal(on),
              setWeatherStage: (stage) => this.view.setWeatherStage(stage),
              setSafetyCar: (info) => this.view.setSafetyCar(info),
              // The crashes' debris and marshals, and their sectors yellow on the map.
              setYellowFlags: (flags) => {
                this.view.setYellowFlags(flags);
                this.minimap.setYellowSectors(yellowSectors(flags));
              },
            },
            built,
          )
        : null;
    if (mode === 'grandPrix') this.hud.usePitLane(built);
    this.view = new SceneView(built, this.playerId, {}, { ...CAMERA_PARAMS }, theme);
    this.minimap = new Minimap(built);
    this.setPlayers(entered.players);
    this.hud.hideBot();
    this.debugOverlay = mode === 'grandPrix' ? null : new DebugOverlay();
    this.controller.onAction('toggleDebug', () => this.debugOverlay?.toggle());
    this.controller.onAction('toggleCamera', () => this.view.toggleCamera());
    this.controller.onAction('toggleRain', () => this.view.toggleRaindrops());
    // A reload closes the socket (the server frees the nickname) and brings the start screen back.
    this.controller.onAction('backToMenu', () => location.reload());
    client.onMessage((message) => {
      if (message.type === 'snapshot') this.snapshot = message;
      else if (message.type === 'players') this.setPlayers(message.players);
      else if (message.type === 'pong') this.rttMs = performance.now() - message.t;
      else if (message.type === 'grandPrix') this.grandPrix?.update(message);
    });
  }

  start(): void {
    this.loop.start(qualitySettings().maxFps);
  }

  /**
   * One fixed tick: this player's numbered input goes to the server (R rides along as `reset`) and
   * moves the predicted world.
   */
  private tick(): void {
    if (this.snapshot) {
      this.predictor.reconcile(this.snapshot);
      this.snapshot = null;
    }
    this.lastInput = this.controller.sample();
    if (this.nextSeq % PING_EVERY_TICKS === 0) {
      this.client.send({ type: 'ping', t: performance.now() });
    }
    this.client.send({ type: 'input', seq: this.nextSeq, input: this.lastInput });
    this.predictor.step(this.nextSeq++, this.lastInput);
    this.audio.tick(this.predictor.current, this.playerId, this.lastInput);
  }

  private render(alpha: number, frameSeconds: number): void {
    this.predictor.decay(frameSeconds);
    const curr = this.predictor.current;
    const prev = this.predictor.before;
    if (!curr || !prev) return; // nothing to draw before the first snapshot
    // Off the track (a Grand Prix driver who is done): watch another car, without the timing strip.
    const car = findCar(curr, this.playerId);
    this.view.follow(car ? this.playerId : (this.grandPrix?.spectate(curr) ?? this.playerId));
    this.hud.setVisible(car !== undefined);
    this.grandPrix?.render(curr);
    this.view.setLookBack(this.controller.isHeld('lookBack'));
    this.view.render(prev, curr, alpha, frameSeconds);
    this.hud.update(curr, this.playerId, performance.now());
    this.minimap.update(curr.cars, this.playerId);
    if (car) this.debugOverlay?.update(curr, car, this.lastInput, this.networkLines());
  }

  /** Network numbers for F3: round trip, how far ahead the prediction runs, last correction. */
  private networkLines(): string[] {
    const rtt = this.rttMs === null ? '-' : `${this.rttMs.toFixed(0)} ms`;
    return [
      `rtt       ${rtt}`,
      `ahead     ${this.predictor.ahead} ticks (inputs the server hasn't run)`,
      `corrected ${this.predictor.lastCorrection.toFixed(2)} m (last snapshot)`,
    ];
  }

  /** Colours, nickname tags and minimap legend for everyone online (sent on every join and leave). */
  private setPlayers(players: readonly PlayerInfo[]): void {
    this.grandPrix?.setPlayers(players);
    for (const p of players) this.view.setLivery(p.id, playerLivery(p.livery));
    this.view.setNameTags(Object.fromEntries(players.map((p) => [p.id, p.nickname])));
    this.minimap.setPlayers({
      ...Object.fromEntries(
        players.map((p) => [p.id, { name: p.nickname, color: playerLivery(p.livery).body }]),
      ),
      [SAFETY_CAR_ID]: { name: 'Safety car', color: '#ffa20a' },
    });
  }
}
