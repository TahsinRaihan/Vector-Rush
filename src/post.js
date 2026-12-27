// Post-processing: HDR render, bloom, then one combined pass for speed blur, tone mapping, grading and vignette.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const FINAL = {
  uniforms: { tDiffuse: { value: null }, blur: { value: 0 }, center: { value: new T.Vector2(0.5, 0.52) }, exposure: { value: 1 }, tone: { value: new T.Vector3(1, 1, 1) }, tint: { value: new T.Vector4(0, 0, 0, 0) }, px: { value: new T.Vector2(1, 1) }, sharp: { value: 0.32 }, time: { value: 0 }, sat: { value: 1.1 }, fade: { value: 1 } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;uniform float blur,exposure,time,sat,fade;uniform vec2 center,px;uniform float sharp;uniform vec3 tone;uniform vec4 tint;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}
    vec3 aces(vec3 x){x*=.62;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){vec2 d=v-center;float r=length(d*vec2(1.25,1.));vec3 c;
      float k=blur*smoothstep(.3,1.,r);
      if(k>.001){c=vec3(0.);float j=h(gl_FragCoord.xy);for(int i=0;i<10;i++){float t=(float(i)+j)/10.;c+=min(texture2D(tDiffuse,v-d*k*t*.12).rgb,vec3(12.));}c/=10.;
        float ca=k*.0018;c.r=mix(c.r,min(texture2D(tDiffuse,v-d*(k*.08+ca)).r,12.),.4);c.b=mix(c.b,min(texture2D(tDiffuse,v-d*(k*.08-ca)).b,12.),.4);}
      else c=texture2D(tDiffuse,v).rgb;
      if(k<.25){vec3 a=min(texture2D(tDiffuse,v+vec2(px.x,0.)).rgb,c*3.+.2),b=min(texture2D(tDiffuse,v-vec2(px.x,0.)).rgb,c*3.+.2),e=min(texture2D(tDiffuse,v+vec2(0.,px.y)).rgb,c*3.+.2),g=min(texture2D(tDiffuse,v-vec2(0.,px.y)).rgb,c*3.+.2);
        vec3 lo=min(min(a,b),min(e,g)),hi=max(max(a,b),max(e,g));c=clamp(c+(c*4.-a-b-e-g)*sharp*(1.-k*4.),min(lo,c)*.85,max(hi,c)*1.12);}
      c=mix(c,c*tint.rgb*1.6+tint.rgb*.06,tint.a*smoothstep(.1,.8,r));
      c=aces(c*exposure*tone);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);c=mix(c,c*c*(3.-2.*c),.22);
      c*=1.-smoothstep(.55,1.15,r)*.3;c=pow(max(c,0.),vec3(1./2.2));c+=(h(gl_FragCoord.xy*1.3)-.5)*.014;gl_FragColor=vec4(c*fade,1.);}`,
};

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.composer = new EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
    this.pass = new RenderPass(new T.Scene(), new T.PerspectiveCamera());
    this.bloom = new UnrealBloomPass(new T.Vector2(4, 4), 0.32, 0.55, 1.0);
    // Invalid pixels would spread across the frame through the blur chain, so drop them first.
    const hp = this.bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = min( max( texel.rgb, vec3( 0.0 ) ), vec3( 40.0 ) ); if ( ! ( texel.r + texel.g + texel.b < 200.0 ) ) texel = vec4( 0.0 );');
    if (!hp.fragmentShader.includes('200.0')) console.warn('Bloom guard was not applied');
    this.final = new ShaderPass(FINAL);
    for (const p of [this.pass, this.bloom, this.final]) this.composer.addPass(p);
    this.u = this.final.uniforms;
  }
  configure(q) { this.bloom.enabled = q.bloom; for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { if (t.samples !== q.msaa) { t.samples = q.msaa; t.dispose(); } } }
  size(w, h) { this.composer.setPixelRatio(1); this.composer.setSize(w, h); this.bloom.setSize(w / 2, h / 2); this.u.px.value.set(1 / w, 1 / h); }
  render(scene, camera, dt) { this.pass.scene = scene; this.pass.camera = camera; this.u.time.value = (this.u.time.value + dt) % 10; this.composer.render(dt); }
}
