// Live surroundings mirrored in the player's bodywork: a small cube map refreshed two faces per frame.
import * as T from 'three';
import { live } from './carModel.js';

export class Reflections {
  constructor(renderer) { this.r = renderer; }

  reset(on) {
    this.on = on; this.face = 0; this.done = 0; live.on.value = 0;
    if (!on) return;
    if (!this.target) {
      this.target = new T.WebGLCubeRenderTarget(128, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
      this.cube = new T.CubeCamera(1.2, 700, this.target); this.cube.coordinateSystem = this.r.coordinateSystem; this.cube.updateCoordinateSystem();
      live.map.value = this.target.texture;
    }
  }

  update(scene, car) {
    if (!this.on) return;
    const r = this.r, shadows = r.shadowMap.autoUpdate, shown = car.visible, old = r.getRenderTarget();
    this.cube.position.copy(car.position); this.cube.position.y += 0.9; this.cube.updateMatrixWorld(true);
    car.visible = false; r.shadowMap.autoUpdate = false;
    for (let i = 0; i < 2; i++) { r.setRenderTarget(this.target, this.face); r.render(scene, this.cube.children[this.face]); this.face = (this.face + 1) % 6; this.done++; }
    r.setRenderTarget(old); r.shadowMap.autoUpdate = shadows; car.visible = shown;
    if (this.done >= 6) live.on.value = 1;
  }
}
