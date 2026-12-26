import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export type PostOptions = { msaa: number; shafts: boolean; bloom: boolean; ao: boolean };
export type PostFrame = {
  dt: number;
  sun: T.Vector3;
  sunColor: T.Color;
  darkness: number;
  shaftStrength: number;
  impact: number;
  /** Cinematic interiors: 1 = normal, lower = softer bloom around practical lights. */
  bloomScale?: number;
  /** 0 at rest → 1 flat out: streaks the edges of the frame, never the truck. */
  rush?: number;
};
const VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const shader = (uniforms: Record<string, unknown>, fragmentShader: string) =>
  new T.ShaderMaterial({ depthTest: false, depthWrite: false, blending: T.NoBlending, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), vertexShader: VERTEX, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + fragmentShader });

/**
 * Everything between the lit scene and the screen, in as few full-size passes
 * as it can be: contact shadows, bloom and light shafts work on small copies,
 * then one pass combines them with the grade and a photographic tone curve,
 * and a last one smooths edges while scaling to the display.
 */
export class PostFX {
  /** The scene renders here; shaders are compiled against it. */
  target: T.WebGLRenderTarget;
  private quad = new FullScreenQuad();
  private occlusion: T.WebGLRenderTarget | null = null;
  private mips: T.WebGLRenderTarget[] = [];
  private rays: T.WebGLRenderTarget | null = null;
  private graded: T.WebGLRenderTarget;
  private ao: T.ShaderMaterial; private pre: T.ShaderMaterial; private down: T.ShaderMaterial; private up: T.ShaderMaterial; private shaft: T.ShaderMaterial; private final: T.ShaderMaterial; private edges: T.ShaderMaterial;
  private projected = new T.Vector3(); private forward = new T.Vector3();
  constructor(private renderer: T.WebGLRenderer, private scene: T.Scene, private camera: T.PerspectiveCamera, private options: PostOptions) {
    const size = renderer.getDrawingBufferSize(new T.Vector2()), w = Math.max(1, size.x), h = Math.max(1, size.y);
    this.target = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: options.msaa });
    this.target.depthTexture = new T.DepthTexture(w, h);
    this.target.depthTexture.type = T.UnsignedIntType;
    const small = { type: T.HalfFloatType, depthBuffer: false } as const;
    if (options.ao) this.occlusion = new T.WebGLRenderTarget(1, 1, { type: T.UnsignedByteType, depthBuffer: false });
    if (options.bloom || options.shafts) for (let i = 0; i < 6; i++) this.mips.push(new T.WebGLRenderTarget(1, 1, small));
    if (options.shafts) this.rays = new T.WebGLRenderTarget(1, 1, small);
    this.graded = new T.WebGLRenderTarget(w, h, { type: T.UnsignedByteType, depthBuffer: false });
    this.ao = shader({ tDepth: null, uProj: new T.Matrix4(), uInv: new T.Matrix4(), uSize: new T.Vector2() }, `
      uniform sampler2D tDepth; uniform mat4 uProj, uInv; uniform vec2 uSize;
      vec3 at(vec2 uv){ float z = texture2D(tDepth, uv).x; vec4 p = uInv * vec4(vec3(uv, z) * 2. - 1., 1.); return p.xyz / p.w; }
      void main(){
        float raw = texture2D(tDepth, vUv).x; if (raw > .99999) { gl_FragColor = vec4(1.); return; }
        vec3 p = at(vUv); float fade = 1. - smoothstep(45., 80., -p.z); if (fade <= 0.) { gl_FragColor = vec4(1.); return; }
        vec2 e = 1. / uSize; vec3 r = at(vUv + vec2(e.x, 0.)) - p, l = p - at(vUv - vec2(e.x, 0.)), u = at(vUv + vec2(0., e.y)) - p, b = p - at(vUv - vec2(0., e.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853, sum = 0., radius = .95;
        float reach = min(radius * uProj[1][1] * .5 / -p.z, .22);
        for (int i = 0; i < 9; i++) {
          float k = (float(i) + .5) / 9., a = turn + float(i) * 2.39996; vec2 q = vUv + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * reach * k;
          vec3 v = at(q) - p; float d2 = dot(v, v), c = max(dot(v, n) - .02 * -p.z * .1 - .012, 0.) / sqrt(d2 + 1e-4);
          sum += c * smoothstep(radius * radius * 2.2, 0., d2);
        }
        gl_FragColor = vec4(vec3(mix(1., clamp(1. - sum / 9. * 2.1, 0., 1.), fade)), 1.);
      }`);
    // The brightest parts, with open sky marked in alpha for the light shafts.
    this.pre = shader({ tScene: null, tDepth: null, uThreshold: 1, uTexel: new T.Vector2() }, `
      uniform sampler2D tScene, tDepth; uniform float uThreshold; uniform vec2 uTexel;
      vec3 bright(vec2 uv){ vec3 c = min(texture2D(tScene, uv).rgb, vec3(24.)); float l = max(c.r, max(c.g, c.b)), k = max(l - uThreshold, 0.); k = k * k / (k + .35); return c * k / max(l, 1e-4) / (1. + l * .12); }
      void main(){ vec2 e = uTexel; vec3 c = bright(vUv + e * vec2(-.5, -.5)) + bright(vUv + e * vec2(1.5, -.5)) + bright(vUv + e * vec2(-.5, 1.5)) + bright(vUv + e * vec2(1.5, 1.5));
        gl_FragColor = vec4(c * .25, step(.99999, texture2D(tDepth, vUv).x)); }`);
    this.down = shader({ tMap: null, uTexel: new T.Vector2() }, `
      uniform sampler2D tMap; uniform vec2 uTexel;
      void main(){ vec2 e = uTexel; vec4 c = texture2D(tMap, vUv) * 4.; c += texture2D(tMap, vUv + e * vec2(-1., -1.)) + texture2D(tMap, vUv + e * vec2(1., -1.)) + texture2D(tMap, vUv + e * vec2(-1., 1.)) + texture2D(tMap, vUv + e * vec2(1., 1.)); gl_FragColor = c / 8.; }`);
    this.up = shader({ tMap: null, tAdd: null, uTexel: new T.Vector2(), uMix: 1 }, `
      uniform sampler2D tMap, tAdd; uniform vec2 uTexel; uniform float uMix;
      void main(){ vec2 e = uTexel; vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(tMap, vUv + e * vec2(x, y)).rgb * (2. - abs(float(x))) * (2. - abs(float(y))); gl_FragColor = vec4(texture2D(tAdd, vUv).rgb + c / 16. * uMix, 1.); }`);
    this.shaft = shader({ tMap: null, uSun: new T.Vector2() }, `
      uniform sampler2D tMap; uniform vec2 uSun;
      void main(){ vec2 step_ = (uSun - vUv) / 20. * .92, uv = vUv + step_ * fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453); float decay = 1.; vec3 sum = vec3(0.);
        for (int i = 0; i < 20; i++) { uv += step_; vec4 s = texture2D(tMap, clamp(uv, .002, .998)); sum += min(s.rgb, vec3(2.5)) * s.a * decay; decay *= .925; } gl_FragColor = vec4(sum / 20., 1.); }`);
    this.final = shader({ tScene: null, tDepth: null, tBloom: null, tRays: null, tAo: null, uAoTexel: new T.Vector2(), uBloom: 0, uRays: 0, uTint: new T.Color(), uExposure: 1, uDark: 0, uImpact: 0, uRush: 0, uTime: 0, uAo: 0, uNearFar: new T.Vector2() }, `
      uniform sampler2D tScene, tDepth, tBloom, tRays, tAo; uniform vec2 uAoTexel, uNearFar; uniform float uBloom, uRays, uExposure, uDark, uImpact, uRush, uTime, uAo; uniform vec3 uTint;
      float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      float metres(vec2 uv){ float z = texture2D(tDepth, uv).x * 2. - 1.; return 2. * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x)); }
      // AgX: highlights roll off to white the way film and good cameras do, instead of clipping to pure orange.
      vec3 agx(vec3 c){
        c = mat3(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956) * c;
        c = mat3(.856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859) * c;
        c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 x2 = c * c, x4 = x2 * x2;
        c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
        // A little more contrast and colour than the neutral curve: a print, not a log scan.
        c = pow(max(c, 0.), vec3(1.24)); float l = dot(c, vec3(.2126, .7152, .0722)); c = l + (c - l) * 1.30;
        c = mat3(1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405) * c;
        c = pow(max(c, 0.), vec3(2.2)); return mat3(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187) * c;
      }
      void main(){
        vec2 centre = vUv - .5; float r2 = dot(centre, centre); vec3 c;
        if (uImpact > .01) { vec2 o = centre * uImpact * .006; c = vec3(texture2D(tScene, vUv + o).r, texture2D(tScene, vUv).g, texture2D(tScene, vUv - o).b); } else c = texture2D(tScene, vUv).rgb;
        if (uRush > .02 && r2 > .03) {
          // The world streams past at the edges; anything as close as the truck stays sharp.
          float w = smoothstep(.03, .30, r2) * uRush * smoothstep(9., 13., metres(vUv));
          if (w > .01) { vec2 o = centre * w * .072; float j = grain(gl_FragCoord.xy) - .5; vec3 s = c; for (int i = 1; i <= 5; i++) s += texture2D(tScene, vUv - o * (float(i) + j) / 5.).rgb; c = s / 6.; }
        }
        if (uAo > 0.) { vec2 e = uAoTexel; float a = (texture2D(tAo, vUv + e * vec2(-.75, -.75)).r + texture2D(tAo, vUv + e * vec2(.75, -.75)).r + texture2D(tAo, vUv + e * vec2(-.75, .75)).r + texture2D(tAo, vUv + e * vec2(.75, .75)).r) * .25;
          float l = dot(c, vec3(.2126, .7152, .0722)); c *= mix(1., mix(a, 1., smoothstep(.35, 1.6, l) * .6), uAo); }
        c += texture2D(tBloom, vUv).rgb * uBloom; c += texture2D(tRays, vUv).rgb * uTint * uRays;
        float l = dot(c, vec3(.2126, .7152, .0722));
        c *= mix(vec3(.95, .99, 1.06), vec3(1.025, 1., .965), smoothstep(.01, .5, l) * (1. - uDark * .8));
        c *= 1. - smoothstep(.16, .62, r2) * (.36 + uDark * .15);
        c = agx(c * uExposure); c = clamp(c, 0., 1.);
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
        gl_FragColor = vec4(c + (grain(gl_FragCoord.xy + uTime * 61.) - .5) * .012, 1.);
      }`);
    this.edges = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tDiffuse: { value: null }, resolution: { value: new T.Vector2() } }, vertexShader: FXAAShader.vertexShader, fragmentShader: FXAAShader.fragmentShader });
    this.setSize(w, h, 1);
  }
  setSize(width: number, height: number, pixelRatio = this.renderer.getPixelRatio()) {
    // Resize once, in physical pixels, including the small working copies.
    const w = Math.max(1, Math.round(width * pixelRatio)), h = Math.max(1, Math.round(height * pixelRatio));
    this.target.setSize(w, h); this.graded.setSize(w, h);
    this.occlusion?.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.rays?.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.edges.uniforms.resolution.value.set(1 / w, 1 / h);
  }
  private pass(material: T.ShaderMaterial, target: T.WebGLRenderTarget | null) { this.quad.material = material; this.renderer.setRenderTarget(target); this.quad.render(this.renderer); }
  render(f: PostFrame) {
    const { renderer, target, camera, options } = this, depth = target.depthTexture, auto = renderer.autoClear;
    renderer.setRenderTarget(target); renderer.autoClear = true; renderer.render(this.scene, camera);
    renderer.autoClear = false;
    const u = this.final.uniforms, scale = f.bloomScale ?? 1;
    if (this.occlusion) {
      const a = this.ao.uniforms; a.tDepth.value = depth; a.uProj.value.copy(camera.projectionMatrix); a.uInv.value.copy(camera.projectionMatrixInverse); a.uSize.value.set(this.occlusion.width, this.occlusion.height);
      this.pass(this.ao, this.occlusion);
    }
    let rays = 0;
    if (this.mips.length) {
      const p = this.pre.uniforms; p.tScene.value = target.texture; p.tDepth.value = depth; p.uThreshold.value = 1.25 - f.darkness * 0.6 + (1 - scale) * 0.5; p.uTexel.value.set(1 / target.width, 1 / target.height);
      this.pass(this.pre, this.mips[0]);
      const step = (from: T.WebGLRenderTarget, to: T.WebGLRenderTarget) => { this.down.uniforms.tMap.value = from.texture; this.down.uniforms.uTexel.value.set(1 / from.width, 1 / from.height); this.pass(this.down, to); };
      step(this.mips[0], this.mips[1]);
      if (this.rays) {
        this.projected.copy(camera.position).addScaledVector(f.sun, 1000).project(camera);
        const facing = Math.max(0, camera.getWorldDirection(this.forward).dot(f.sun));
        rays = f.shaftStrength * Math.pow(facing, 2.2) * (1 - f.darkness) * 2.4;
        if (rays > 0.004) { this.shaft.uniforms.tMap.value = this.mips[1].texture; this.shaft.uniforms.uSun.value.set(this.projected.x * 0.5 + 0.5, this.projected.y * 0.5 + 0.5); this.pass(this.shaft, this.rays); }
        else rays = 0;
      }
      if (options.bloom) {
        // Down through the halves, back up adding each on the way: a wide, soft, cheap glow.
        for (let i = 2; i < 6; i++) step(this.mips[i - 1], this.mips[i]);
        let last = this.mips[5];
        for (let i = 4; i >= 1; i--) {
          const s = this.up.uniforms, from = i === 4 ? this.mips[5] : this.scratch(i + 1); s.tMap.value = (i === 4 ? last : from).texture; s.tAdd.value = this.mips[i].texture; s.uTexel.value.set(1 / this.mips[i + 1].width, 1 / this.mips[i + 1].height); s.uMix.value = 0.85;
          this.pass(this.up, this.scratch(i)); last = this.scratch(i);
        }
      }
    }
    u.tScene.value = target.texture; u.tDepth.value = depth;
    u.tBloom.value = options.bloom ? this.scratch(1).texture : null; u.uBloom.value = options.bloom ? (0.1 + f.darkness * 0.16) * scale : 0;
    u.tRays.value = this.rays?.texture ?? null; u.uRays.value = rays; u.uTint.value.copy(f.sunColor);
    u.tAo.value = this.occlusion?.texture ?? null; u.uAo.value = this.occlusion ? 0.9 : 0; if (this.occlusion) u.uAoTexel.value.set(1 / this.occlusion.width, 1 / this.occlusion.height);
    u.uExposure.value = renderer.toneMappingExposure * 1.5; u.uDark.value = f.darkness; u.uImpact.value = f.impact; u.uRush.value = f.rush ?? 0; u.uTime.value = (u.uTime.value + f.dt) % 7; u.uNearFar.value.set(camera.near, camera.far);
    this.pass(this.final, this.graded);
    this.edges.uniforms.tDiffuse.value = this.graded.texture; this.pass(this.edges, null);
    renderer.autoClear = auto;
  }
  private extra: T.WebGLRenderTarget[] = [];
  /** Second copy of a mip, since a target cannot be read and written at once. */
  private scratch(i: number) {
    const m = this.mips[i]; let t = this.extra[i];
    if (!t) t = this.extra[i] = new T.WebGLRenderTarget(m.width, m.height, { type: T.HalfFloatType, depthBuffer: false });
    if (t.width !== m.width || t.height !== m.height) t.setSize(m.width, m.height);
    return t;
  }
  dispose() {
    for (const t of [this.target, this.graded, this.occlusion, this.rays, ...this.mips, ...this.extra]) t?.dispose();
    this.target.depthTexture?.dispose();
    for (const m of [this.ao, this.pre, this.down, this.up, this.shaft, this.final, this.edges]) m.dispose();
    this.quad.dispose();
  }
}
