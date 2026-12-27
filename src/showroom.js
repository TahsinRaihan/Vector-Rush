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
    const rimL = new T.SpotLight(0x86b4ff, 220, 22, 0.7, 0.9, 2); rimL.position.set(-6, 4.5, -5.5);
    const rimR = new T.SpotLight(0xffc89a, 90, 22, 0.7, 0.9, 2); rimR.position.set(6.5, 3, -5);
    s.add(key, key.target, rimL, rimL.target, rimR, rimR.target);
    // Mirrored copy below a translucent floor gives a clean floor reflection.
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), g = x.createRadialGradient(256, 256, 40, 256, 256, 256);
    g.addColorStop(0, 'rgba(255,255,255,.84)'); g.addColorStop(0.45, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,1)'); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    const floor = new T.Mesh(new T.CircleGeometry(30, 64), new T.MeshStandardMaterial({ color: 0x15181d, roughness: 0.42, metalness: 0.2, transparent: true, opacity: 0.9, envMapIntensity: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = 1; s.add(floor);
    const ring = new T.Mesh(new T.RingGeometry(3.18, 3.21, 128), new T.MeshBasicMaterial({ color: new T.Color(0xff3b2f).multiplyScalar(2.2), fog: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.006; ring.renderOrder = 2; s.add(ring);
    const tube = new T.MeshBasicMaterial({ color: new T.Color(0xdfeaff).multiplyScalar(2.6), fog: false }), wall = new T.MeshStandardMaterial({ color: 0x14171c, roughness: 0.75, metalness: 0.2 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, r = 13;
      const p = new T.Mesh(new T.BoxGeometry(5.2, 9, 0.4), wall); p.position.set(Math.sin(a) * r, 4.2, Math.cos(a) * r); p.rotation.y = a; s.add(p);
      const l = new T.Mesh(new T.BoxGeometry(0.05, 6.5, 0.05), tube); l.position.set(Math.sin(a + 0.224) * (r - 0.5), 3.6, Math.cos(a + 0.224) * (r - 0.5)); s.add(l);
    }
    this.pivot = new T.Group(); this.mirror = new T.Group(); this.mirror.scale.y = -1; s.add(this.pivot, this.mirror);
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

  model(i) {
    if (!this.models.has(i)) this.models.set(i, new CarModel(CARS[i], { hero: true, lights: true }));
    return this.models.get(i);
  }

  select(i, paint) {
    if (this.current) { this.pivot.remove(this.current.root); }
    this.current = this.model(i); this.current.setPaint(paint ?? CARS[i].paint);
    this.current.root.position.set(0, 0, 0); this.current.root.rotation.set(0, 0, 0);
    this.pivot.add(this.current.root); this.enter = 0;
  }

  orbit(dx, dy) { this.angle -= dx * 0.008; this.tiltY = T.MathUtils.clamp(this.tiltY + dy * 0.004, -0.28, 0.6); this.idle = 3; }

  update(dt, w, h) {
    this.t += dt; this.idle -= dt; if (this.idle < 0) this.angle += dt * 0.13;
    this.enter = Math.min(1, this.enter + dt * 1.6); const e = 1 - (1 - this.enter) ** 3;
    const m = this.current; if (!m) return;
    this.pivot.position.y = 0; m.sus.y = 0; m.body.position.y = 0; m.spinAngle = (1 - e) * -7; m.root.position.z = (1 - e) * -2.4; m.pose({ steer: 0.32 * e });
    m.tail.emissiveIntensity = 2 + 5 * Math.max(0, 1 - this.enter * 1.4);
    m.brakeGlow.forEach((s) => (s.material.opacity = 0.22));
    const c = this.cam, wide = w / h; c.aspect = wide; c.fov = wide > 1.2 ? 27 : wide > 0.8 ? 38 : 56;
    const a = this.angle, r = 9.4, y = 1.75 + this.tiltY * 4;
    c.position.set(Math.sin(a) * r, y, Math.cos(a) * r); c.lookAt(0, 0.55, 0);
    if (wide > 1) c.setViewOffset(w, h, -w * 0.12, h * 0.05, w, h); else c.setViewOffset(w, h, 0, h * 0.04, w, h);
  }
}
