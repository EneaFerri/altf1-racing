import * as THREE from 'three';
import { qualitySettings } from './quality';

/** The sharpest pixel ratio High draws at (a 3× phone's would cost more than it shows). */
const MAX_PIXEL_RATIO = 2;

/** Owns the WebGL renderer (at the graphics quality's resolution) and keeps it sized to the window. */
export function createRenderer(): THREE.WebGLRenderer {
  const quality = qualitySettings();
  const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias });
  renderer.setPixelRatio(
    quality.pixelRatio === 'device' ? Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO) : 1,
  );
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);
  return renderer;
}

export function bindResize(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}
