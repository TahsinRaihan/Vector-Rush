import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const url = (p) => new URL('../assets/' + p, import.meta.url).href;
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const images = new T.TextureLoader();
const cache = new Map();

export let anisotropy = 4;
export const setAnisotropy = (n) => (anisotropy = n);

export function texture(path, { srgb = false, repeat = true } = {}) {
  if (!cache.has(path))
    cache.set(path, images.loadAsync(url(path)).then((t) => {
      if (srgb) t.colorSpace = T.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = anisotropy;
      return t;
    }));
  return cache.get(path);
}

// Loads a car detail level: geometries keyed by part name (e.g. "body_paint"), plus wheel positions and size in `meta`.
export async function carParts(path) {
  const g = await gltf.loadAsync(url(path)), parts = { meta: g.scene.userData }, names = { color: 'tint', uv: 'mr' };
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.geometry, geo = new T.BufferGeometry();
    for (const [name, a] of Object.entries(src.attributes)) {
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
      geo.setAttribute(names[name] || name, new T.BufferAttribute(out, a.itemSize));
    }
    geo.setIndex(src.index);
    geo.applyMatrix4(o.matrixWorld);
    parts[o.name] = geo;
  });
  return parts;
}
