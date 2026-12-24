import * as THREE from 'three';
import {
  BOT_PARAMS,
  buildBotPlan,
  CAR_PARAMS,
  headingOf,
  locateOnTrack,
  runoffAt,
  surfaceHeight,
  type Track,
} from '@altf1/shared';

// The distance boards before the bends braked for (Monza's; 01_docs/themes.md), as the macOS app's
// (`Trackside.swift`): 200, 150, 100 and 50 m before the turn-in, on the bend's outside.

/** Boards count down to a bend braked for from at least this much faster (m/s), over this long (m). */
const SPEED_DROP = 14;
const LEAST_LENGTH = 45;
/** The slowest point of a bend is about this far after its turn-in (m). */
const TURN_IN = 6;
const METRES = [200, 150, 100, 50] as const;
/** A board (m): its half width, its height, its foot over the ground; how far inside the wall. */
const BOARD = { half: 0.55, height: 0.8, foot: 0.8, inside: 1.3 } as const;

/** A bend braked for: where the cars turn in, its slowest point (a sample) and how long they brake. */
export interface Braking {
  readonly turnIn: number;
  readonly apex: number;
  readonly length: number;
}

/** The bends a Medium bot brakes for, round the lap from its fastest point. Pure. */
export function brakingPoints(track: Track): Braking[] {
  const { speed } = buildBotPlan(track, CAR_PARAMS, BOT_PARAMS.medium);
  const n = speed.length;
  const at = (i: number): number => speed[i % n]!;
  // From a fast point on, so that no braking is cut in two by the line.
  const start = speed.indexOf(Math.max(...speed));
  const bends: Braking[] = [];
  let i = 0;
  while (i < n) {
    if (at(start + i + 1) >= at(start + i) - 0.05) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && at(start + j + 1) < at(start + j) + 0.02) j++;
    const apex = (start + j) % n;
    const length = ((j - i) * track.length) / n;
    if (at(start + i) - speed[apex]! > SPEED_DROP && length > LEAST_LENGTH) {
      bends.push({ turnIn: track.samples[apex]!.distance - TURN_IN, apex, length });
    }
    i = j + 1;
  }
  return bends;
}

/** The boards of every braking point: black figures on white, on two legs, facing the cars. */
export function createBrakeBoards(track: Track): THREE.Group {
  const group = new THREE.Group();
  const steel = new THREE.MeshLambertMaterial({ color: '#3a3f45' });
  const plate = new THREE.PlaneGeometry(BOARD.half * 2, BOARD.height);
  const back = new THREE.BoxGeometry(BOARD.half * 2 + 0.06, BOARD.height + 0.06, 0.04);
  const leg = new THREE.BoxGeometry(0.06, BOARD.foot, 0.06);
  const faces = METRES.map(
    (m) => new THREE.MeshLambertMaterial({ map: createDistanceTexture(String(m)) }),
  );
  const n = track.samples.length;
  for (const bend of brakingPoints(track)) {
    // On the outside of the bend.
    const side = track.samples[bend.apex]!.curvature > 0 ? 'left' : 'right';
    const k = side === 'right' ? 1 : -1;
    METRES.forEach((metres, row) => {
      if (metres > bend.length + 60) return;
      const along = (bend.turnIn - metres + track.length) % track.length;
      const i = Math.floor((along / track.length) * n) % n;
      const s = track.samples[i]!;
      const out = k * (s.halfWidth + runoffAt(track, side, i) - BOARD.inside);
      const p = { x: s.position.x + s.normal.x * out, z: s.position.z + s.normal.z * out };
      // Not on another stretch of the road.
      if (Math.abs(locateOnTrack(track, p).lateral) <= s.halfWidth) return;
      const board = new THREE.Group();
      board.position.set(p.x, surfaceHeight(s, out), p.z);
      // Its face (+z) towards the cars coming.
      board.rotation.y = headingOf(s.tangent);
      const face = new THREE.Mesh(plate, faces[row]);
      face.position.set(0, BOARD.foot + BOARD.height / 2, 0.03);
      const frame = new THREE.Mesh(back, steel);
      frame.position.set(0, BOARD.foot + BOARD.height / 2, 0);
      const legs = [-0.36, 0.36].map((x) => {
        const mesh = new THREE.Mesh(leg, steel);
        mesh.position.set(x, BOARD.foot / 2, 0);
        return mesh;
      });
      board.add(face, frame, ...legs);
      group.add(board);
    });
  }
  return group;
}

/** Black figures on a white board. */
function createDistanceTexture(text: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [128, 96];
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  ctx.fillStyle = '#f4f4f1';
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 64px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 52, 116);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
