import * as THREE from 'three';
import { toWorld } from '@altf1/shared';
import type { CarPose } from '../CarView';
import type { CameraParams } from './params';

/** Driver's-eye camera, locked to the car (no smoothing): what the car does, the view does. */
export class FirstPersonCamera {
  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly params: CameraParams,
  ) {}

  /** `yawOffset` turns the head from the same eye position (π = looking back). */
  update(pose: CarPose, yawOffset: number): void {
    const p = this.params;
    const eye = toWorld({ x: pose.x, z: pose.z }, pose.heading, p.eyeAhead, 0);
    this.camera.position.set(eye.x, (pose.y ?? 0) + p.eyeHeight, eye.z);
    // Yaw first, then pitch: the camera looks down -Z like the car, so rotation.y = heading. The
    // car's own pitch and roll tilt the view too (the other way when looking back).
    const facing = Math.cos(yawOffset);
    const carPitch = (pose.pitch ?? 0) * facing;
    const carRoll = (pose.roll ?? 0) * facing;
    this.camera.rotation.set(p.pitch + carPitch, pose.heading + yawOffset, carRoll, 'YXZ');
  }
}
