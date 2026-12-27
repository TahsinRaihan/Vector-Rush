// Garage scene: softbox-lit studio with a reflective floor and turntable.
import * as T from 'three';
import { CarModel } from './carModel.js';
import { CARS } from './config.js';

export class Showroom {
  constructor(renderer) {
    const s = (this.scene = new T.Scene());
    s.background = new T.Color(0x07090c);
    s.fog = new T.Fog(0x07090c, 13, 34);
    s.environment = this.studioEnv(renderer);
    this.cam = new T.PerspectiveCamera(30, 1, 0.1, 80);
    this.angle = 0.75; this.tiltY = 0; this.idle = 0; this.models = new Map(); this.t = 0;
    const key = new T.SpotLight(0xffffff, 260, 24, 0.62, 0.8, 2);
    key.position.set(3.5, 8.5, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.radius = 5; key.shadow.camera.near = 4; key.shadow.camera.far = 16;
    const rimL = new T.SpotLight(0x86b4ff, 110, 22, 0.7, 0.9, 2); rimL.position.set(-6, 4.5, -5.5);
    const rimR = new T.SpotLight(0xffc89a, 90, 22, 0.7, 0.9, 2); rimR.position.set(6.5, 3, -5);
    s.add(key, key.target, rimL, rimL.target, rimR, rimR.target);
    const floor = new T.Mesh(new T.CircleGeometry(30, 64), new T.MeshStandardMaterial({ color: 0x101216, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.25 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor); this.floor = floor; this.renderer = renderer;
    // Polished floor: the scene is drawn again from below and blurred through its mipmaps.
    this.mirror = new T.WebGLRenderTarget(1024, 1024, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); this.mirrorCam = new T.PerspectiveCamera();
    floor.material.onBeforeCompile = (sh) => {
      this.screen = sh.uniforms.screen = { value: new T.Vector2(1, 1) }; sh.uniforms.mir = { value: this.mirror.texture };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D mir;uniform vec2 screen;').replace('#include <emissivemap_fragment>', `vec2 mu=gl_FragCoord.xy/screen;mu.y=1.-mu.y;float fr=.16+.6*pow(1.-abs(dot(normalize(vViewPosition),normal)),2.5);
        vec3 mr=textureLod(mir,mu,1.2).rgb*.6+textureLod(mir,mu,3.).rgb*.4;totalEmissiveRadiance+=min(mr,vec3(4.))*fr;`);
    };
    const ring = new T.Mesh(new T.RingGeometry(3.18, 3.21, 128), new T.MeshBasicMaterial({ color: new T.Color(0xff3b2f).multiplyScalar(2.2), fog: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; s.add(ring);
    const tube = new T.MeshBasicMaterial({ color: new T.Color(0xdfeaff).multiplyScalar(2.6), fog: false }), wall = new T.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.6, metalness: 0.3 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, r = 13;
      const p = new T.Mesh(new T.BoxGeometry(5.2, 9, 0.4), wall); p.position.set(Math.sin(a) * r, 4.2, Math.cos(a) * r); p.rotation.y = a; s.add(p);
      const l = new T.Mesh(new T.BoxGeometry(0.05, 6.5, 0.05), tube); l.position.set(Math.sin(a + 0.224) * (r - 0.5), 3.6, Math.cos(a + 0.224) * (r - 0.5)); s.add(l);
    }
    this.pivot = new T.Group(); s.add(this.pivot);
  }

  studioEnv(renderer) {
    const s = new T.Scene(), box = (w, h, x, y, z, k, c = 0xffffff) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    s.background = new T.Color(0x0b0d11);
    box(3.2, 9, 0, 7, 0, 7); box(1.1, 9, 3.6, 6, 0, 5); box(1.1, 9, -3.6, 6, 0, 5);
    box(9, 1.4, 0, 2.6, 9, 3); box(9, 1.2, 0, 2.6, -9, 2.4, 0xaecbff); box(1.2, 10, 9, 2, 0, 1.6, 0xffdcbc); box(1.2, 10, -9, 2, 0, 2, 0xb8d2ff);
    const pm = new T.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.012); pm.dispose();
    return rt.texture;
  }

  // Models load on demand; the previous car stays on the turntable until the next one is ready.
  async select(i, paint) {
    this.want = i;
    if (!this.models.has(i)) { await CarModel.load(CARS[i], 0); if (!this.models.has(i)) this.models.set(i, new CarModel(CARS[i], { lod: 0, lights: true })); }
    if (this.want !== i) return;
    if (this.current) this.pivot.remove(this.current.root);
    this.current = this.models.get(i); this.current.setPaint(paint ?? CARS[i].paint);
    this.current.root.position.set(0, 0, 0); this.current.root.rotation.set(0, 0, 0);
    this.pivot.add(this.current.root); this.enter = 0;
  }

  // Fetches the neighboring cars so browsing feels instant.
  prefetch(i) { const n = CARS.length; for (const d of [1, n - 1]) CarModel.load(CARS[(i + d) % n], 0).catch(() => {}); }

  orbit(dx, dy) { this.angle -= dx * 0.008; this.tiltY = T.MathUtils.clamp(this.tiltY + dy * 0.004, -0.28, 0.6); this.idle = 3; }

  update(dt, w, h) {
    this.t += dt; this.idle -= dt; if (this.idle < 0) this.angle += dt * 0.13;
    this.enter = Math.min(1, this.enter + dt * 1.6); const e = 1 - (1 - this.enter) ** 3;
    const m = this.current; if (!m) return;
    this.pivot.position.y = 0; m.sus.y = 0; m.body.position.y = 0; m.spinAngle = (1 - e) * -7; m.root.position.z = (1 - e) * -2.4; m.pose({ steer: 0.32 * e });
    m.tail.emissiveIntensity = 1.1 + 5 * Math.max(0, 1 - this.enter * 1.4);
    m.headGlow.forEach((s) => { s.level = 0.35; s.scale.setScalar(0.8); }); m.brakeGlow.forEach((s) => (s.level = 0.22));
    const c = this.cam, wide = w / h; c.aspect = wide; c.fov = wide > 1.2 ? 27 : wide > 0.8 ? 38 : 56;
    const a = this.angle, r = 9.4, y = 1.75 + this.tiltY * 4;
    c.position.set(Math.sin(a) * r, y, Math.cos(a) * r); c.lookAt(0, 0.55, 0);
    const ox = wide > 1 ? -w * 0.12 : 0, oy = h * (wide > 1 ? 0.05 : 0.04); c.setViewOffset(w, h, ox, oy, w, h);
    this.reflect(w, h, ox, oy);
  }

  reflect(w, h, ox, oy) {
    const c = this.cam, m = this.mirrorCam, r = this.renderer, old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, size = r.getDrawingBufferSize(this._s ??= new T.Vector2());
    m.fov = c.fov; m.aspect = c.aspect; m.near = c.near; m.far = c.far; m.position.set(c.position.x, -c.position.y, c.position.z); m.lookAt(0, -0.55, 0); m.setViewOffset(w, h, ox, -oy, w, h);
    this.floor.visible = this.current.shade.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.mirror); r.clear(); r.render(this.scene, m); r.setRenderTarget(old); r.shadowMap.autoUpdate = auto; this.floor.visible = this.current.shade.visible = true;
    this.screen?.value.copy(size);
  }
}
