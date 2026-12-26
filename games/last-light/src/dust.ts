import * as T from 'three';
import { atmosphereUniforms } from './atmosphere';

/** Billowing dust and spray: soft, lit puffs that grow, drift and thin out. One draw for every wheel on the road. */
export class Dust {
  mesh: T.Mesh;
  private geometry = new T.InstancedBufferGeometry(); private place: T.InstancedBufferAttribute; private look: T.InstancedBufferAttribute; private tint: T.InstancedBufferAttribute; private material: T.ShaderMaterial;
  private p: Float32Array; private v: Float32Array; private life: Float32Array; private span: Float32Array; private size: Float32Array; private grow: Float32Array; private strength: Float32Array; private kind: Uint8Array; private next = 0;
  constructor(private capacity: number, light: { sun: T.DirectionalLight; sky: T.HemisphereLight }) {
    const n = capacity; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n).fill(9); this.span = new Float32Array(n).fill(1); this.size = new Float32Array(n); this.grow = new Float32Array(n); this.strength = new Float32Array(n); this.kind = new Uint8Array(n);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128; const c = canvas.getContext('2d')!;
    // A lumpy puff: many soft blobs, denser in the middle, so the edge is never a circle.
    let s = 7; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = Math.pow(r(), 0.8) * 34, q = 12 + r() * 18 * (1 - d / 60), x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
    const map = new T.CanvasTexture(canvas);
    this.geometry.setAttribute('position', new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); this.look = new T.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(T.DynamicDrawUsage); this.tint = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage);
    this.geometry.setAttribute('place', this.place); this.geometry.setAttribute('look', this.look); this.geometry.setAttribute('tint', this.tint); this.geometry.instanceCount = 0;
    this.material = new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uMap: { value: map }, uSun: { value: light.sun.color }, uSky: { value: light.sky.color }, uSunPower: { value: 1 }, uSkyPower: { value: 1 }, uSunDir: atmosphereUniforms.uSunDir },
      vertexShader: `attribute vec4 place; attribute vec2 look; attribute vec3 tint; varying vec2 vUv; varying float vAlpha; varying vec3 vTint; varying float vUp; varying vec3 vRay;
        void main(){ float a = look.y; mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a)); vUv = r * position.xy + .5; vAlpha = look.x; vTint = tint; vUp = position.y;
          vec4 c = viewMatrix * vec4(place.xyz, 1.); vRay = place.xyz - cameraPosition; c.xy += position.xy * place.w; vAlpha *= smoothstep(1.2, 4.5, -c.z); gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uSun, uSky, uSunDir; uniform float uSunPower, uSkyPower; varying vec2 vUv; varying float vAlpha; varying vec3 vTint; varying float vUp; varying vec3 vRay;
        void main(){ float m = texture2D(uMap, clamp(vUv, 0., 1.)).a * vAlpha; if (m < .004) discard; float back = pow(max(dot(normalize(vRay), uSunDir), 0.), 6.);
          gl_FragColor = vec4(vTint * (uSky * uSkyPower * (.75 + vUp * .5) + uSun * uSunPower * (.16 + vUp * .14 + back * .55)), m); }`,
    });
    this.mesh = new T.Mesh(this.geometry, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.userData.routeWorld = true;
  }
  /** kind 0 dust, 1 water, 2 bright spark-warm exhaust. */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, span: number, strength: number, kind = 0) {
    const i = this.next; this.next = (i + 1) % this.capacity; const k = i * 3;
    this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz; this.life[i] = 0; this.span[i] = span; this.size[i] = size; this.grow[i] = grow; this.strength[i] = strength; this.kind[i] = kind;
  }
  /** What a vehicle's rear wheels lift, given how fast it goes and how much it slides. */
  wake(x: number, y: number, z: number, yaw: number, speed: number, slide: number, wet: number, dt: number, track = 0.86, back = 1.6) {
    const s = Math.sin(yaw), c = Math.cos(yaw), rate = (Math.min(1, speed / 24) * 15 + Math.min(1, slide) * 34) * (0.55 + 0.45 * (1 - wet));
    let n = rate * dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const side = Math.random() > 0.5 ? 1 : -1, j = (Math.random() - 0.5) * 0.35, w = wet > 0.45 && Math.random() < wet;
      this.puff(x - s * back + c * (side * track + j), y + 0.14, z - c * back - s * (side * track + j), s * speed * 0.16 + (Math.random() - 0.5) * 1.5, 0.45 + Math.random() * (w ? 2.2 : 0.8), c * speed * 0.16 + (Math.random() - 0.5) * 1.5, w ? 0.28 : 0.5 + Math.random() * 0.3, w ? 1.6 : 2.1 + speed * 0.035 + slide, w ? 0.55 : 1.05 + Math.random() * 0.9, (w ? 0.34 : 0.13 + Math.min(1, speed / 34) * 0.16) + slide * 0.22, w ? 1 : 0);
    }
  }
  update(dt: number, sunPower: number, skyPower: number) {
    const P = this.place.array as Float32Array, L = this.look.array as Float32Array, C = this.tint.array as Float32Array; let n = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] >= this.span[i]) continue; this.life[i] += dt; const t = this.life[i] / this.span[i]; if (t >= 1) continue;
      const k = i * 3, drag = Math.exp(-dt * 1.9); this.v[k] = this.v[k] * drag + 0.5 * dt; this.v[k + 2] *= drag; this.v[k + 1] = this.kind[i] === 1 ? this.v[k + 1] - 7 * dt : this.v[k + 1] * drag + 0.12 * dt;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      P[n * 4] = this.p[k]; P[n * 4 + 1] = this.p[k + 1] + this.size[i] * 0.2; P[n * 4 + 2] = this.p[k + 2]; P[n * 4 + 3] = this.size[i] + this.grow[i] * Math.sqrt(t);
      L[n * 2] = this.strength[i] * Math.min(1, t * 9) * (1 - t) * (1 - t * 0.35); L[n * 2 + 1] = i * 2.4 + t * (i % 2 ? 0.7 : -0.7);
      const kind = this.kind[i]; C[n * 3] = kind === 1 ? 0.62 : kind === 2 ? 2.4 : 0.50; C[n * 3 + 1] = kind === 1 ? 0.64 : kind === 2 ? 1.5 : 0.335; C[n * 3 + 2] = kind === 1 ? 0.64 : kind === 2 ? 0.7 : 0.225; n++;
    }
    this.geometry.instanceCount = n; this.mesh.visible = n > 0; const u = this.material.uniforms; u.uSunPower.value = sunPower * 0.32; u.uSkyPower.value = skyPower;
    for (const [a, size] of [[this.place, 4], [this.look, 2], [this.tint, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
  }
  dispose() { this.geometry.dispose(); (this.material.uniforms.uMap.value as T.Texture).dispose(); this.material.dispose(); }
}
