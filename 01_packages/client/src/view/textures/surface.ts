import * as THREE from 'three';
import { qualitySettings } from '../quality';

/**
 * A surface's images, drawn pixel by pixel (pure): its colour (RGBA bytes, sRGB) and, for a bumpy
 * one, its normal map, both `size`² and tileable.
 */
export interface SurfaceImage {
  readonly size: number;
  readonly albedo: Uint8Array;
  readonly normal?: Uint8Array;
}

/** A surface's textures, ready for a material (`surfaceMaterial`). */
export interface Surface {
  readonly map: THREE.Texture;
  readonly normalMap?: THREE.Texture;
}

/**
 * An RGBA image of `size`² from `shade(x, y, s, t)`: [r, g, b] or [r, g, b, a] in 0..1 (sRGB), with
 * s, t = the pixel's centre in 0..1. Row 0 is the texture's v = 0 (its bottom).
 */
export function paint(
  size: number,
  shade: (x: number, y: number, s: number, t: number) => readonly number[],
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const t = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const c = shade(x, y, (x + 0.5) / size, t);
      const i = (y * size + x) * 4;
      out[i] = byte(c[0]!);
      out[i + 1] = byte(c[1]!);
      out[i + 2] = byte(c[2]!);
      out[i + 3] = c.length > 3 ? byte(c[3]!) : 255;
    }
  }
  return out;
}

const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** A colour `#rrggbb` as [r, g, b] in 0..1. */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const cache = new Map<string, Surface>();

/**
 * The surface `key` drawn by `draw` at the quality's size (`full` on High, half on Balanced), once
 * per page: every race after the first reuses it.
 */
export function surface(key: string, full: number, draw: (size: number) => SurfaceImage): Surface {
  const size = Math.max(16, full * qualitySettings().textureScale);
  const id = `${key}@${size}`;
  let found = cache.get(id);
  if (!found) {
    const image = draw(size);
    found = {
      map: texture(image.albedo, image.size, THREE.SRGBColorSpace),
      ...(image.normal && { normalMap: texture(image.normal, image.size, THREE.NoColorSpace) }),
    };
    cache.set(id, found);
  }
  return found;
}

function texture(data: Uint8Array, size: number, colorSpace: THREE.ColorSpace): THREE.Texture {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = qualitySettings().anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** A material showing `surface` (its colour and its bumps) under the scene's lights. */
export function surfaceMaterial(
  surface: Surface,
  params: THREE.MeshLambertMaterialParameters = {},
): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    map: surface.map,
    ...(surface.normalMap && { normalMap: surface.normalMap }),
    ...params,
  });
}
