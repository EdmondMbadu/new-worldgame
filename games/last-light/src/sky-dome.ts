import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmosphereUniforms } from './atmosphere';

/**
 * The sky, drawn once into a wrap-around picture and then refreshed a sliver
 * at a time. That buys clouds with real depth: rays march through a layer of
 * cumulus, each step asking how much sunlight reaches it. The sun's disc, its
 * glow and the stars stay analytic, so they are sharp at any resolution.
 */
const MAP = `
  const float SKY_LOW = .06;
  vec2 skyUv(vec3 d){ return vec2(atan(d.x, d.z) / 6.2831853 + .5, sqrt(clamp((d.y + SKY_LOW) / (1. + SKY_LOW), 0., 1.))); }
  vec3 skyDir(vec2 uv){ float h = uv.y * uv.y * (1. + SKY_LOW) - SKY_LOW, a = (uv.x - .5) * 6.2831853, r = sqrt(max(0., 1. - h * h)); return vec3(sin(a) * r, h, cos(a) * r); }`;
const NOISE = `
  float h13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y), mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(h12(i), h12(i + vec2(1,0)), u.x), mix(h12(i + vec2(0,1)), h12(i + vec2(1,1)), u.x), u.y); }
  float fbm2(vec2 p){ float v = 0., a = .5; mat2 r = mat2(.8, .6, -.6, .8); for (int i = 0; i < 4; i++) { v += a * n2(p); p = r * p * 2.03 + 11.7; a *= .5; } return v; }`;
const GRADIENT = `
  vec3 skyGradient(vec3 d, vec3 sun, vec3 sunColor, vec3 zenith, vec3 horizon, float haze){
    float up = clamp(d.y, 0., 1.), mu = max(dot(d, sun), 0.);
    // Real skies pass through pale air between the warm horizon and the blue overhead.
    vec3 pale = mix(vec3(dot(horizon, vec3(.333))) * vec3(.98, 1.04, 1.06), zenith * 2.1 + .05, .5);
    vec3 c = mix(horizon, pale, smoothstep(0., .20, up)); c = mix(c, zenith, smoothstep(.07, .72, up));
    c = mix(c, sunColor, mu * mu * exp(-up * 7.) * .30);
    // Away from the sun the horizon is cooler and dimmer.
    c *= mix(.80, 1., .5 + .5 * dot(normalize(d.xz + 1e-4), normalize(sun.xz + 1e-4)));
    return c;
  }`;
export class SkyDome {
  mesh: T.Mesh; material: T.ShaderMaterial;
  private target: T.WebGLRenderTarget; private quad: FullScreenQuad; private cloud: T.ShaderMaterial; private slice = 0; private slices: number;
  constructor(tier: number, geometry: T.BufferGeometry) {
    const width = [1024, 1536, 2048][tier], height = [320, 480, 640][tier];
    this.slices = [64, 128, 128][tier];
    this.target = new T.WebGLRenderTarget(width, height, { type: T.HalfFloatType, depthBuffer: false, wrapS: T.RepeatWrapping, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.cloud = new T.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: atmosphereUniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 uSunDir, uSunColor, uZenith, uHorizon; uniform float uTime, uCloud, uStorm, uDark, uHaze;
        ${MAP} ${NOISE} ${GRADIENT}
        const float BASE = 1150.;
        float TOP(){ return BASE + mix(1500., 1900., uStorm); }
        float cover(vec2 p){ return fbm2(p * .00021 + vec2(uTime * .0011, uTime * .0004)); }
        float density(vec3 p, float c, float detail){
          float h = (p.y - BASE) / (TOP() - BASE); if (h < 0. || h > 1.) return 0.;
          float round_ = smoothstep(0., .10, h) * (1. - smoothstep(.25 + c * .75, .45 + c * .9, h));
          vec3 q = p * .00105 + vec3(uTime * .0042, 0., uTime * .0016);
          float shape = n3(q) * .55 + n3(q * 2.1 + 3.7) * .29 + n3(q * 4.4 + 9.1) * .16;
          float d = (shape * .62 + c * .72) * round_ - mix(.86, .47, uCloud) + uStorm * .05;
          if (d <= 0.) return 0.;
          if (detail > .5) d -= (n3(p * .0088 + uTime * .01) * .6 + n3(p * .021) * .4) * .13 * (1. - smoothstep(0., .35, d));
          return clamp(d * 3.4, 0., 1.);
        }
        float phase(float m, float g){ return (1. - g * g) / pow(1. + g * g - 2. * g * m, 1.5); }
        void main(){
          vec3 d = skyDir(vUv), sun = normalize(uSunDir); float mu = dot(d, sun);
          vec3 air = skyGradient(d, sun, uSunColor, uZenith, uHorizon, uHaze), col = air; float hide = 0.;
          // High ice cloud: long combed streaks that catch the last light.
          if (d.y > .015) {
            vec2 c = d.xz / (d.y + .12); float s = fbm2(c * vec2(.55, 1.5) + vec2(uTime * .002, 0.) + fbm2(c * .7) * 1.6), comb = fbm2(c * vec2(2.2, 9.) + 4.);
            float ice = smoothstep(.50, .86, s * .78 + comb * .3) * smoothstep(.02, .22, d.y) * .55 * (1. - uStorm * .7);
            vec3 iceLight = mix(uHorizon * .85 + uZenith * .35, uSunColor * 1.25, .35 + .5 * pow(max(mu, 0.), 3.));
            col = mix(col, iceLight * mix(1., .22, uDark), ice); hide = ice * .5;
          }
          if (d.y > .012) {
            float t0 = BASE / d.y, t1 = min(TOP() / d.y, 34000.), through = 1.; vec3 light = vec3(0.); float reach = 0., weight = 0.;
            if (t0 < 34000.) {
              const int STEPS = 44; float dt = (t1 - t0) / float(STEPS), t = t0 + dt * (.25 + .5 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))));
              // The sun can be under the horizon while the cloud tops still see it.
              vec3 toSun = normalize(vec3(sun.x, max(sun.y, .035), sun.z)); float ph = phase(mu, .62) * .34 + phase(mu, -.18) * .30 + .20;
              vec3 key = mix(vec3(1.), uSunColor, mix(.62, .95, smoothstep(.16, .02, sun.y))) * 4.2 * (1. - uDark * .93) * (1. - uStorm * .45), sky = (uZenith * .95 + uHorizon * .5 + .05) * mix(1., .52, uStorm);
              for (int i = 0; i < STEPS; i++, t += dt) {
                vec3 p = d * t; float c = cover(p.xz), n = density(p, c, 1.);
                if (n > .002) {
                  float shade = 0., st = 110.; vec3 q = p;
                  for (int j = 0; j < 4; j++) { q += toSun * st; shade += density(q, c, 0.) * st; st *= 1.75; }
                  float h = (p.y - BASE) / (TOP() - BASE), step_ = n * dt * .0042;
                  vec3 lit = key * ph * (exp(-shade * .0052) * .86 + exp(-shade * .0011) * .16) * (1. - exp(-n * 5.) * .55) + sky * (.34 + .66 * h);
                  float a = 1. - exp(-step_); light += lit * a * through; reach += t * a * through; weight += a * through; through *= 1. - a;
                  if (through < .02) break;
                }
              }
              if (weight > .001) {
                float away = reach / weight, veil = 1. - exp(-max(away - 1500., 0.) * .00006 * (.7 + uHaze * .5));
                vec3 body = light / weight; body = mix(body, air * 1.02, veil);
                float a = weight * smoothstep(.012, .05, d.y); col = mix(col, body, a); hide = max(hide, a);
              }
            }
          }
          col = mix(col, uHorizon * .92, smoothstep(.02, -.05, d.y) * .8);
          gl_FragColor = vec4(col, hide);
        }`,
    });
    this.quad = new FullScreenQuad(this.cloud);
    this.material = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: { ...atmosphereUniforms, uDome: { value: this.target.texture } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `precision highp float; varying vec3 vDir; uniform sampler2D uDome; uniform vec3 uSunDir, uSunColor; uniform float uDark, uStorm, uFlash;
        ${MAP} ${NOISE}
        void main(){
          vec3 d = normalize(vDir); float mu = dot(d, uSunDir); vec2 at = skyUv(d); const vec2 e = vec2(1.1 / 2048., 1.1 / 640.); vec4 s = (texture2D(uDome, at + e * vec2(.4, 1.)) + texture2D(uDome, at + e * vec2(-1., .4)) + texture2D(uDome, at + e * vec2(1., -.4)) + texture2D(uDome, at + e * vec2(-.4, -1.))) * .25; vec3 col = s.rgb;
          float clear_ = 1. - s.a * .92;
          float glow = pow(max(mu, 0.), 900.) * 1.5 + pow(max(mu, 0.), 90.) * .34 + pow(max(mu, 0.), 9.) * .10;
          col += uSunColor * glow * (.35 + .65 * clear_) * (1. - uDark * .95) * (1. - uStorm * .55);
          col += uSunColor * smoothstep(.99988, .99994, mu) * 26. * clear_ * (1. - uDark) * step(-.02, d.y);
          vec2 sp = d.xz / (d.y + 1.2) * 180., cell = floor(sp); float seed = h12(cell); vec2 off = fract(sp) - .31 - .38 * vec2(h12(cell + 37.), h12(cell + 71.));
          float size2 = .004 + .008 * smoothstep(.995, 1., seed), width2 = size2 + .22 * dot(fwidth(sp), fwidth(sp));
          col += mix(vec3(.61, .76, 1.), vec3(1., .88, .73), h12(cell + 8.)) * step(.982, seed) * exp(-dot(off, off) / width2) * size2 / width2 * uDark * clear_ * clear_ * smoothstep(.05, .31, d.y) * 1.6;
          col += vec3(.75, .8, 1.) * uFlash * (.4 + s.a);
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new T.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  /** Redraws one sliver, or everything when the scene is first lit. */
  update(renderer: T.WebGLRenderer, everything = false) {
    const { width, height } = this.target, old = renderer.getRenderTarget(), auto = renderer.autoClear;
    this.target.scissorTest = !everything;
    if (!everything) { const w = Math.ceil(width / this.slices); this.target.scissor.set(this.slice * w, 0, w, height); this.slice = (this.slice + 1) % this.slices; }
    renderer.autoClear = false; renderer.setRenderTarget(this.target); this.quad.render(renderer);
    renderer.setRenderTarget(old); renderer.autoClear = auto;
  }
  dispose() { this.target.dispose(); this.cloud.dispose(); this.material.dispose(); this.quad.dispose(); }
}
