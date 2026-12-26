import * as T from 'three';
import { smooth, type Mission } from './missions';
import { chapterLook, sunElevation } from './night';

export { LOOKS, chapterLook, sunElevation, type ChapterLook } from './night';

type Key = {
  e: number;
  zenith: string;
  horizon: string;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  fog: string;
  exposure: number;
};
const KEYS: Key[] = [
  // Daylight is clear and deep: a saturated zenith, blue aerial perspective on
  // the far ridges and red-earth bounce light, so the near ground stays crisp.
  { e: 30, zenith: '#2a68bd', horizon: '#b9d3e4', sun: '#fff3dc', sunI: 5.2, hemiSky: '#a9c6e4', hemiGround: '#7d6149', hemiI: 1.0, fog: '#9fb9cc', exposure: 0.9 },
  { e: 14, zenith: '#2a5fae', horizon: '#e2c9a0', sun: '#ffe2b2', sunI: 5.0, hemiSky: '#9dbbdc', hemiGround: '#7d5f46', hemiI: 0.98, fog: '#9fb2bf', exposure: 0.9 },
  { e: 6, zenith: '#2a5296', horizon: '#f3ad70', sun: '#ffb466', sunI: 4.4, hemiSky: '#90a9cb', hemiGround: '#6b4d3a', hemiI: 0.9, fog: '#ae9f98', exposure: 0.95 },
  { e: 1.5, zenith: '#26437f', horizon: '#ff8d4e', sun: '#ff8a44', sunI: 3.0, hemiSky: '#8292ba', hemiGround: '#5a4133', hemiI: 0.72, fog: '#c08a76', exposure: 1.04 },
  { e: -1.5, zenith: '#233a73', horizon: '#e0706a', sun: '#f06a44', sunI: 0.55, hemiSky: '#66709f', hemiGround: '#433027', hemiI: 0.55, fog: '#96707e', exposure: 1.12 },
  { e: -5, zenith: '#172653', horizon: '#7b5577', sun: '#b77a7a', sunI: 0, hemiSky: '#56628f', hemiGround: '#302a2a', hemiI: 0.48, fog: '#4c4c6c', exposure: 1.3 },
  { e: -9, zenith: '#0e1837', horizon: '#2f3a60', sun: '#9ab0d6', sunI: 0, hemiSky: '#4d6189', hemiGround: '#28282a', hemiI: 0.46, fog: '#223050', exposure: 1.45 },
  { e: -16, zenith: '#070e20', horizon: '#15223a', sun: '#9ab0d6', sunI: 0, hemiSky: '#3f5578', hemiGround: '#222422', hemiI: 0.44, fog: '#142238', exposure: 1.55 },
];

export type SkyState = {
  elevation: number;
  sunDir: T.Vector3;
  lightDir: T.Vector3;
  lightColor: T.Color;
  lightIntensity: number;
  zenith: T.Color;
  horizon: T.Color;
  sunColor: T.Color;
  hemiSky: T.Color;
  hemiGround: T.Color;
  hemiIntensity: number;
  fog: T.Color;
  exposure: number;
  /** 0 in daylight → 1 in full night. Drives lamps, stars and headlights. */
  darkness: number;
  moon: number;
};

// A colour script for the five approaches. Fade back to the shared night
// illumination once the vehicle lamps take over.
const evenings = [
  ['#2c66ad', '#f0b887', '#ffd59c', '#b5afa8'],
  ['#2b5668', '#b4c9c2', '#e2e6cf', '#8fa9a4'],
  ['#35549a', '#f2a07c', '#ffc184', '#b89c98'],
  ['#26336c', '#c79596', '#ffa478', '#77708f'],
  ['#1d2f49', '#dd9560', '#ffb671', '#6b7885'],
].map(row => row.map(hex => new T.Color(hex)));
const c = (s: string) => new T.Color(s);
const scratch = { a: new T.Color(), b: new T.Color() };
function lerpKey(e: number, pick: (k: Key) => string) {
  const out = new T.Color();
  if (e >= KEYS[0].e) return out.set(pick(KEYS[0]));
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i],
      b = KEYS[i + 1];
    if (e <= a.e && e >= b.e) {
      const t = (a.e - e) / (a.e - b.e);
      scratch.a.set(pick(a));
      scratch.b.set(pick(b));
      return out.copy(scratch.a).lerp(scratch.b, t);
    }
  }
  return out.set(pick(KEYS[KEYS.length - 1]));
}
function lerpNum(e: number, pick: (k: Key) => number) {
  if (e >= KEYS[0].e) return pick(KEYS[0]);
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i],
      b = KEYS[i + 1];
    if (e <= a.e && e >= b.e) return T.MathUtils.lerp(pick(a), pick(b), (a.e - e) / (a.e - b.e));
  }
  return pick(KEYS[KEYS.length - 1]);
}

export function skyState(m: Mission, progress: number, out?: SkyState): SkyState {
  const look = chapterLook(m);
  const e = sunElevation(m, progress);
  const rad = T.MathUtils.degToRad(e);
  const sunDir = (out?.sunDir ?? new T.Vector3()).set(
    Math.sin(look.azimuth) * Math.cos(rad),
    Math.sin(rad),
    Math.cos(look.azimuth) * Math.cos(rad),
  );
  const storm = look.storm;
  const sunI = lerpNum(e, (k) => k.sunI) * (1 - storm * 0.42);
  const moon = smooth(-4, -11, e) * 0.62;
  const moonDir = new T.Vector3(-0.45, 0.72, -0.55).normalize();
  const useSun = sunI >= moon;
  const [blue, rim, gold, air] = evenings[m.id] ?? evenings[0];
  const dusk = smooth(-9, 2, e);
  const state: SkyState = {
    elevation: e,
    sunDir,
    lightDir: (out?.lightDir ?? new T.Vector3()).copy(useSun ? sunDir : moonDir),
    lightColor: useSun ? lerpKey(e, (k) => k.sun) : c('#a9bddb'),
    lightIntensity: Math.max(sunI, moon),
    zenith: lerpKey(e, (k) => k.zenith).lerp(blue, .6 * dusk),
    horizon: lerpKey(e, (k) => k.horizon).lerp(rim, .62 * dusk),
    sunColor: lerpKey(e, (k) => k.sun).lerp(gold, .6 * dusk),
    hemiSky: lerpKey(e, (k) => k.hemiSky),
    hemiGround: lerpKey(e, (k) => k.hemiGround),
    hemiIntensity: lerpNum(e, (k) => k.hemiI) * (1 - storm * 0.18),
    fog: lerpKey(e, (k) => k.fog).lerp(air, .52 * dusk),
    exposure: lerpNum(e, (k) => k.exposure) * (1 + storm * 0.08),
    darkness: smooth(4, -7, e),
    moon,
  };
  if (out) Object.assign(out, state);
  return state;
}

/** Shared uniforms for sky, fog and foliage. The same objects are bound to every shader. */
export const atmosphereUniforms = {
  uSunDir: { value: new T.Vector3(0, 0.2, 1) },
  uSunColor: { value: new T.Color('#ffb870') },
  uZenith: { value: new T.Color('#34599a') },
  uHorizon: { value: new T.Color('#ffbd7e') },
  uFogBase: { value: 0 },
  uFogFalloff: { value: 0.07 },
  uHaze: { value: 1 },
  uMist: { value: 0.6 },
  /** Metres of clear air around the camera before haze begins. */
  uFogClear: { value: 45 },
  uTime: { value: 0 },
  uCloud: { value: 0.4 },
  uStorm: { value: 0.2 },
  uDark: { value: 0 },
  /** Light from the whole sky. Plants are too many for the reflection map that lights everything else, so they add this. */
  uSkyFill: { value: new T.Color(0, 0, 0) },
  uFlash: { value: 0 },
};

const FOG_VERTEX_PARS = `
#ifdef USE_FOG
varying vec3 vFogWorld;
#endif
`;
const FOG_VERTEX = `
#ifdef USE_FOG
  vec4 fogWorldP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    fogWorldP = instanceMatrix * fogWorldP;
  #endif
  fogWorldP = modelMatrix * fogWorldP;
  vFogWorld = fogWorldP.xyz;
  vFogDepth = - mvPosition.z;
#endif
`;
const FOG_FRAGMENT_PARS = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uFogBase;
  uniform float uFogFalloff;
  uniform float uHaze;
  uniform float uMist;
  uniform float uFogClear;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;
const FOG_FRAGMENT = `
#ifdef USE_FOG
  vec3 fogRay = vFogWorld - cameraPosition;
  float fogDist = max(length(fogRay), 0.0001);
  vec3 fogDir = fogRay / fogDist;
  #ifdef FOG_EXP2
    // Height fog: dense mist settles in valleys, thin air on the ridges.
    float fogH = max(vFogWorld.y - uFogBase, 0.0);
    float fogLocal = fogDensity * (1.0 + uMist * 3.0 * exp(-fogH * uFogFalloff));
    // The first stretch of road stays crisp; haze builds with distance beyond it.
    float fogFactor = 1.0 - exp(-max(fogDist - uFogClear, 0.0) * fogLocal * uHaze);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  // Aerial perspective: warm toward the sun, cooler away from it.
  float fogSun = pow(max(dot(fogDir, uSunDir), 0.0), 6.0);
  vec3 fogTint = mix(fogColor, uSunColor * 0.95, fogSun * 0.42);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, clamp(fogFactor, 0.0, 1.0));
#endif
`;

const WEATHER_PARS = `
float wh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(wh(i), wh(i + vec3(1,0,0)), f.x), mix(wh(i + vec3(0,1,0)), wh(i + vec3(1,1,0)), f.x), f.y), mix(mix(wh(i + vec3(0,0,1)), wh(i + vec3(1,0,1)), f.x), mix(wh(i + vec3(0,1,1)), wh(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
const WEATHER = `
  // Sun, rain and dust: broad stains that run downward, and a fine grain up close.
  vec3 wp = mod(vFogWorld, 512.); float stain = wn(wp * vec3(.9, .55, .9)) * .55 + wn(wp * vec3(3.7, 1.3, 3.7)) * .45;
  float gritFade = 1. - smoothstep(6., 26., vFogDepth), grit = gritFade > 0. ? wn(wp * 38.) - .5 : 0.;
  diffuseColor.rgb *= .80 + stain * .36 + grit * .16 * gritFade;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.333))) * vec3(1.12, .96, .82), smoothstep(.55, .95, stain) * .22);
`;
/** Wrap any built-in material so it uses height fog and sun-tinted aerial perspective. */
export function atmospheric(mat: T.Material) {
  if ((mat as any).__atmosphere || (mat as T.ShaderMaterial).isShaderMaterial || !(mat as any).fog) return;
  (mat as any).__atmosphere = true;
  const std = mat as T.MeshStandardMaterial;
  const plain = std.isMeshStandardMaterial && !std.map && !mat.transparent && !std.userData.clean && !mat.hasOwnProperty('onBeforeCompile') && std.emissive.getHex() === 0;
  const previous = mat.onBeforeCompile;
  // Three's default cache key is the onBeforeCompile source: capture it now,
  // before wrapping, or every wrapped material would share one program.
  const baseKey = mat.hasOwnProperty('customProgramCacheKey')
    ? mat.customProgramCacheKey.call(mat)
    : previous.toString();
  mat.onBeforeCompile = (shader, renderer) => {
    previous.call(mat, shader, renderer);
    Object.assign(shader.uniforms, atmosphereUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\n' + FOG_VERTEX_PARS)
      .replace('#include <fog_vertex>', FOG_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <fog_pars_fragment>', FOG_FRAGMENT_PARS + (plain ? WEATHER_PARS : ''))
      .replace('#include <fog_fragment>', FOG_FRAGMENT);
    if (plain) shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + WEATHER)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (stain - .5) * .22, .04, 1.);');
  };
  mat.customProgramCacheKey = () => baseKey + '|atm' + (plain ? 'w' : '');
  mat.needsUpdate = true;
}

/** JS mirror of the sky's horizon colour in a direction; keeps distant fog on-palette. */
export function horizonTint(state: SkyState, dir: T.Vector3, out: T.Color) {
  const mu = Math.max(0, dir.x * state.sunDir.x + dir.z * state.sunDir.z);
  return out.copy(state.fog).lerp(state.sunColor, Math.pow(mu, 3) * 0.25 * (1 - state.darkness));
}
