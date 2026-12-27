// Photographic sky dome. Images store compressed HDR values (x / (1 + x)) that the shader expands again.
import * as T from 'three';
import { texture } from './assets.js';

export async function makeSky(name, { gain = 1, tint = 0xffffff, rotate = 0, stars = 0, saturate = 1, ground = null } = {}) {
  const map = await texture(`sky/${name}.webp`, { srgb: true });
  map.wrapT = T.ClampToEdgeWrapping;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const mat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { map: { value: map }, gain: { value: gain }, tint: { value: new T.Color(tint) }, rot: { value: rotate }, stars: { value: stars }, sat: { value: saturate }, ground: { value: new T.Color(ground ?? 0) }, useGround: { value: ground === null ? 0 : 1 } },
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform sampler2D map;uniform float gain,rot,stars,sat,useGround;uniform vec3 tint,ground;
      float h(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5);}
      void main(){vec3 n=normalize(d);vec2 uv=vec2(fract(atan(n.z,n.x)/6.2831853+.5+rot),clamp(asin(n.y)/3.1415927+.5,.501,.999));
      vec3 c=textureLod(map,uv,0.).rgb;c=c/max(vec3(1.)-c,.004);float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,sat)*tint*gain;
      if(stars>0.){vec3 q=floor(n*230.);float s=h(q);c+=vec3(.8,.9,1.)*smoothstep(.9975,1.,s)*stars*smoothstep(.05,.4,n.y);}
      if(useGround>.5)c=mix(c,ground,(1.-smoothstep(-.06,.0,n.y)));
      gl_FragColor=vec4(min(c,vec3(60.)),1.);}`,
  });
  const dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), mat);
  dome.scale.setScalar(500);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}

export function envFrom(renderer, dome) {
  const pm = new T.PMREMGenerator(renderer), s = new T.Scene(), p = dome.parent;
  s.add(dome);
  const rt = pm.fromScene(s, 0, 0.1, 1000);
  if (p) p.add(dome); else s.remove(dome);
  pm.dispose();
  return rt.texture;
}
