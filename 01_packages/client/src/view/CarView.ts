import * as THREE from 'three';
import type { CarDamage, CrossingLevel, Punctures, TyreCompound } from '@altf1/shared';
import { carModel, type Finish, type Merged } from './car/carModel';
import {
  damageLook,
  looseTread,
  PUNCTURED_HEIGHT,
  WHEEL_RADIUS,
  type CarDamageLook,
} from './carDamageLook';
import { TYRE_BANDS, type Livery } from './pixelTexture';

/** Interpolated car pose handed to the View each frame. */
export interface CarPose {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly steer: number;
  /** Signed forward speed (m/s), used to spin the wheels. */
  readonly forwardSpeed: number;
  /** Slip angle (rad), used to lean the body outwards in slides. */
  readonly slip: number;
  /** Height of the road under the car (m; left out on a flat track: 0). */
  readonly y?: number;
  /** Nose-up angle from the slope along the heading (rad; left out on a flat track: 0). */
  readonly pitch?: number;
  /** Lean from a banked corner's tilt, right side up (rad; left out where the road is level: 0). */
  readonly roll?: number;
  /** The road it is on where the track crosses over itself (Suzuka's bridge); left out elsewhere. */
  readonly level?: CrossingLevel;
  /** The car's damage (Grand Prix only); left out: drawn as new. */
  readonly damage?: CarDamage;
  /** Its flat tyres (Grand Prix only, `puncturedTyres`); left out: none. */
  readonly punctures?: Punctures;
  /** Its tyres' compound (Grand Prix only): the sidewalls' band; left out: none. */
  readonly compound?: TyreCompound;
}

/** Visual front-wheel angle at full lock (rad). Purely cosmetic. */
const MAX_WHEEL_STEER = 0.4;
/** The steering wheel's turn at full lock (rad, as the macOS app's). */
const STEERING_WHEEL_TURN = 1.2;
/** Body roll per radian of slip. Purely cosmetic (~2° at full lock). */
const ROLL_PER_SLIP = 0.1;

/** The body's lean (rad) out of a slide of `slip` rad: none in reverse, where the slip is ±π. */
export const leanOf = (slip: number): number => ROLL_PER_SLIP * slip * Math.max(0, Math.cos(slip));

/** A fully flat tyre is drawn this much lower (share of its height). */
const FLAT_SQUASH = 0.35;
/** A punctured wheel's bare rim is this much of the tyre's width: inside its loose tread. */
const RIM_WIDTH = 0.8;
/** The red of the lit rear lights, and of the unlit ones. */
const LAMP_LIT = '#ff2a1f';
const LAMP_DIM = '#3a0c0a';
/** A sidewall band with no compound shown (the dry practice tyre): the mediums' yellow. */
const DEFAULT_BAND = TYRE_BANDS.medium;

/** One wheel's moving parts. */
interface Wheel {
  readonly pivot: THREE.Group;
  readonly spinner: THREE.Group;
  /** The tyre (rubber, band, cover): hidden when punctured, leaving the bare rim. */
  readonly tyre: THREE.Group;
  readonly tread: THREE.Group;
  readonly steers: boolean;
}

/**
 * The F1 car (`view/car/carModel`, a port of the macOS app's), in local space: forward is −Z,
 * right is +X, up is +Y, so `rotation.y = heading` matches the simulation directly. The same model
 * from both cameras: in first person the eye sits behind the driver's helmet, looking through the
 * halo at the steering wheel turning and the nose (`CAMERA_PARAMS.pov`).
 */
export class CarView {
  readonly object = new THREE.Group();
  private readonly wheels: Wheel[] = [];
  /** Damage: the front wing's halves (hinged at the nose), the rear wing round its axle. */
  private readonly wingHalves: readonly [THREE.Group, THREE.Group];
  private readonly rearWing: THREE.Group;
  private readonly steeringWheel: THREE.Group;
  /** Which wheels are punctured now, and how long their treads have flapped (s). */
  private punctured: CarDamageLook['punctured'] = [false, false, false, false];
  private flapSeconds = 0;
  /** The damage drawn now (redrawn only when it changes). */
  private damage: CarDamage | undefined;
  /** The flat tyres drawn now, as a key ('' = none). */
  private flatKey = '';
  /** The car's own materials (the geometries are the model's, shared by every car). */
  private readonly materials: Record<Finish, THREE.Material>;
  private readonly lamp: THREE.MeshBasicMaterial;
  private readonly lampHalo: THREE.MeshBasicMaterial;
  private readonly band: THREE.MeshLambertMaterial;
  private readonly treadMaterial: THREE.MeshLambertMaterial;
  private wet = false;
  private compound: TyreCompound | undefined;

  /**
   * `opacity` < 1 draws a see-through car (time trial's ghost) that never hides what's behind it.
   * `rearLights`: the red lights of a night race or the rain, lit (01_docs/themes.md,
   * 01_docs/weather.md); `setRearLights` switches them later.
   */
  constructor(colors: Livery, opacity = 1, rearLights = false) {
    const see = opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {};
    this.lamp = new THREE.MeshBasicMaterial({ color: LAMP_DIM, ...see });
    // A soft glow round each lit light, adding to what is behind it.
    this.lampHalo = new THREE.MeshBasicMaterial({
      color: '#ff3b2e',
      fog: false,
      transparent: true,
      opacity: 0.4 * opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.band = new THREE.MeshLambertMaterial({ color: DEFAULT_BAND, ...see });
    this.materials = {
      // Paint and carbon: a clear-coat shine under the sun.
      gloss: new THREE.MeshPhongMaterial({
        vertexColors: true,
        shininess: 60,
        specular: '#333333',
        ...see,
      }),
      matte: new THREE.MeshLambertMaterial({ vertexColors: true, ...see }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, ...see }),
      lamp: this.lamp,
      halo: this.lampHalo,
      band: this.band,
    };
    // Both faces: the loose tread is an open band, seen from inside through the gap over the rim.
    this.treadMaterial = new THREE.MeshLambertMaterial({
      color: '#141414',
      side: THREE.DoubleSide,
      ...see,
    });

    const model = carModel(colors);
    this.object.add(this.meshes(model.body));
    this.wingHalves = [0, 1].map((i) => {
      const hinge = this.meshes(model.frontWing[i]!);
      hinge.position.set(...model.frontHinges[i]!);
      this.object.add(hinge);
      return hinge;
    }) as [THREE.Group, THREE.Group];
    this.rearWing = this.meshes(model.rearWing);
    this.rearWing.position.set(...model.rearAxle);
    this.object.add(this.rearWing);
    const mount = new THREE.Group();
    mount.position.set(...model.wheelMount.position);
    mount.rotation.x = model.wheelMount.tilt;
    this.steeringWheel = this.meshes(model.steeringWheel);
    mount.add(this.steeringWheel);
    this.object.add(mount);

    for (const wheel of model.wheels) {
      const pivot = new THREE.Group();
      pivot.position.set(...wheel.position);
      const spinner = new THREE.Group();
      const tyre = this.meshes(wheel.tyre);
      spinner.add(tyre, this.meshes(wheel.hub));
      const tread = new THREE.Group();
      tread.add(new THREE.Mesh(wheel.tread, this.treadMaterial));
      tread.visible = false;
      pivot.add(spinner, this.meshes(wheel.duct), tread);
      this.object.add(pivot);
      this.wheels.push({ pivot, spinner, tyre, tread, steers: wheel.steers });
    }
    this.setRearLights(rearLights);
  }

  /** A group of `merged`'s meshes, each in the car's material for its finish. */
  private meshes(merged: Merged): THREE.Group {
    const group = new THREE.Group();
    for (const [finish, geometry] of Object.entries(merged) as [Finish, THREE.BufferGeometry][]) {
      const mesh = new THREE.Mesh(geometry, this.materials[finish]);
      // The lights' glow: drawn after the car, through it never.
      if (finish === 'halo') mesh.renderOrder = 1;
      group.add(mesh);
    }
    return group;
  }

  /** Wet-weather tyres (the rain): the blue band on every wheel's sidewalls, whatever the livery. */
  setWetTyres(on: boolean): void {
    this.wet = on;
    this.showBand();
  }

  /** The sidewalls' band: the compound's (Grand Prix); without one, the wets' blue in the rain. */
  private showBand(): void {
    const band = this.compound
      ? TYRE_BANDS[this.compound]
      : this.wet
        ? TYRE_BANDS.wet
        : DEFAULT_BAND;
    this.band.color.set(band);
  }

  /** The red rear lights lit or dim (a night race; the rain switches them live). */
  setRearLights(on: boolean): void {
    this.lamp.color.set(on ? LAMP_LIT : LAMP_DIM);
    this.lampHalo.visible = on;
  }

  /** Frees the car's materials when it leaves the race (the geometries are shared: `carModel`). */
  dispose(): void {
    for (const material of Object.values(this.materials)) material.dispose();
    this.treadMaterial.dispose();
  }

  update(pose: CarPose, frameSeconds: number): void {
    this.object.position.set(pose.x, pose.y ?? 0, pose.z);
    // Euler order YXZ: roll (local Z) first, then pitch (local X), then yaw: the car leans to the
    // outside of the slide and noses up a climb. With no pitch it is the same as yaw then roll.
    const roll = (pose.roll ?? 0) + leanOf(pose.slip);
    this.object.rotation.set(pose.pitch ?? 0, pose.heading, roll, 'YXZ');

    // Steering right (+) turns the wheels clockwise seen from above (negative Y rotation), and the
    // steering wheel clockwise as the driver sees it (negative Z).
    const spin = (pose.forwardSpeed * frameSeconds) / WHEEL_RADIUS;
    for (const wheel of this.wheels) {
      if (wheel.steers) wheel.pivot.rotation.y = -pose.steer * MAX_WHEEL_STEER;
      wheel.spinner.rotation.x -= spin;
    }
    this.steeringWheel.rotation.z = -pose.steer * STEERING_WHEEL_TURN;
    this.flapTreads(pose, frameSeconds);
    const flatKey = pose.punctures ? pose.punctures.map(Number).join('') : '';
    if (pose.damage !== this.damage || flatKey !== this.flatKey) {
      this.flatKey = flatKey;
      this.showDamage(pose.damage, pose.punctures);
    }
    if (pose.compound !== this.compound) {
      this.compound = pose.compound;
      this.showBand();
    }
  }

  /**
   * Draws `damage` (see `damageLook`): front wing halves bent down or gone, the rear wing tilted or
   * gone, flat tyres squashed onto the road (a punctured one fully). Undefined = as new.
   */
  private showDamage(damage: CarDamage | undefined, punctures?: Punctures): void {
    this.damage = damage;
    const look = damage ? damageLook(damage, punctures) : null;
    const [left, right] = this.wingHalves;
    // The outer end down: +Z rotation lowers the left half (−X), −Z the right one.
    left.rotation.z = look?.frontWing.left.droop ?? 0;
    right.rotation.z = -(look?.frontWing.right.droop ?? 0);
    left.visible = !look?.frontWing.left.missing;
    right.visible = !look?.frontWing.right.missing;
    // Trailing edge (+Z, the rear) down.
    this.rearWing.rotation.x = look?.rearWing.tilt ?? 0;
    this.rearWing.visible = !look?.rearWing.missing;
    this.punctured = look?.punctured ?? [false, false, false, false];
    this.wheels.forEach((wheel, i) => {
      // Punctured: the bare rim on the road, under its loose tread; else flattened by the damage.
      const punctured = this.punctured[i]!;
      const squash = punctured ? 1 : 1 - FLAT_SQUASH * (look?.flat[i] ?? 0);
      wheel.pivot.scale.y = squash;
      wheel.pivot.position.y = WHEEL_RADIUS * (punctured ? PUNCTURED_HEIGHT : squash);
      // The rim (`PUNCTURED_RIM` of the wheel) is the hub's own size: only the tyre goes.
      wheel.tyre.visible = !punctured;
      wheel.spinner.scale.x = punctured ? RIM_WIDTH : 1;
      wheel.tread.visible = punctured;
    });
  }

  /** Each punctured wheel's loose tread, flapping at the car's speed (see `looseTread`). */
  private flapTreads(pose: CarPose, frameSeconds: number): void {
    if (!this.punctured.some(Boolean)) return;
    this.flapSeconds += frameSeconds;
    this.wheels.forEach((wheel, i) => {
      if (!this.punctured[i]) return;
      const { lift, roll, flap, stretch, squeeze } = looseTread(
        this.flapSeconds,
        pose.forwardSpeed,
        wheel.spinner.rotation.x,
        i,
      );
      wheel.tread.position.y = lift;
      wheel.tread.rotation.set(roll, flap, 0);
      wheel.tread.scale.set(1, stretch, squeeze);
    });
  }
}
