import type { Settings } from './save';

/**
 * Three rendering tiers. High is the full look. Balanced keeps the sun shafts,
 * bloom, contact shading and scenery, but drops terrain self-shadowing and
 * headlight shadows, and thins the grass and far vegetation. Light is built for
 * older phones and integrated graphics. Edges are smoothed in the post pass.
 */
export type Tier = 0 | 1 | 2;
export const TIER_NAMES = ['Light', 'Balanced', 'High'] as const;
export const TIERS = {
  pixelCap: [1, 1.25, 1.5],
  shadowMap: [1024, 1536, 2048],
  terrainShadows: [false, false, true],
  headlightShadows: [false, false, true],
  /** Grass tufts relative to the full field; trees on the far hills; bushes, ferns and reeds. */
  grass: [0.16, 0.55, 1],
  hills: [900, 2200, 4200],
  undergrowth: [300, 900, 1700],
  pebbles: [600, 1100, 1500],
  rain: [200, 380, 550],
  birds: [9, 13, 17],
  fireflies: [60, 100, 140],
  smoke: [8, 12, 16],
  post: [
    { msaa: 0, shafts: false, bloom: false, ao: false },
    { msaa: 0, shafts: true, bloom: true, ao: true },
    { msaa: 0, shafts: true, bloom: true, ao: true },
  ],
} as const;

type DeviceHints = {
  gpu: string;
  memory?: number;
  cores?: number;
  touch: boolean;
};
/** Mobile and integrated GPUs that struggle with the full look. */
const WEAK_GPU =
  /swiftshader|llvmpipe|software|softpipe|mali-(4|t\d|g31|g51|g52|g57)|adreno( \(tm\))? [1-5]\d\d|powervr|videocore|vivante|intel.*(gma|hd graphics( [2-6]\d\d\d?)?$)|intel\(r\) hd graphics/;
const CAPABLE_MOBILE = /apple|adreno( \(tm\))? [6-9]\d\d|mali-g(6[1-9]|7\d|[89]\d\d?)|xclipse|immortalis/;
const INTEGRATED = /intel|uhd|iris|radeon\(tm\) graphics|vega [3-8]\b/;

/** Pick a starting tier from what the browser tells us about the device. */
export function detectTier(settings: Pick<Settings, 'quality'>, hints: DeviceHints): Tier {
  if (settings.quality === 'high') return 2;
  if (settings.quality === 'medium') return 1;
  if (settings.quality === 'low') return 0;
  const gpu = hints.gpu.toLowerCase();
  const memory = hints.memory ?? 8,
    cores = hints.cores ?? 8;
  if (WEAK_GPU.test(gpu) || memory <= 2 || cores <= 2) return 0;
  if (hints.touch) return CAPABLE_MOBILE.test(gpu) && memory >= 4 ? 1 : 0;
  if (INTEGRATED.test(gpu) || memory <= 4 || cores <= 4) return 1;
  return 2;
}
/** Device hints from a live WebGL context. */
export function deviceHints(gl: WebGLRenderingContext | WebGL2RenderingContext): DeviceHints {
  let gpu = '';
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  } catch {
    /* Unknown GPUs are judged by memory, cores and input alone. */
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    gpu,
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
    touch: typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches,
  };
}

/**
 * Keeps the frame rate smooth on whatever device is running the game. Every
 * 1.5 s of driving it reads the slow end of recent frame times: a struggling
 * device first renders fewer pixels (down to 60 %), then steps down a tier;
 * sustained headroom brings the resolution back. It never raises the tier, so
 * the look does not flicker between settings.
 */
export class FrameGovernor {
  scale = 1;
  private frames: number[] = [];
  private elapsed = 0;
  private settle = 2.5;
  private calm = 0;
  constructor(
    public tier: Tier,
    private adaptive: boolean,
  ) {}
  /**
   * Starts from a measurement instead of a guess: `ms` is what one finished
   * frame cost while the scene was still behind the loading screen, with the
   * processor and the graphics chip taking turns (so about 17 still holds 60).
   */
  begin(ms: number): boolean {
    if (!this.adaptive || !Number.isFinite(ms) || ms <= 20) return false;
    const steps: [number, number, number][] = [[26, 0, 0.85], [34, 0, 0.7], [58, 1, 0.85], [Infinity, 2, 0.8]];
    const [, down, scale] = steps.find(([limit]) => ms <= limit)!;
    this.tier = Math.max(0, this.tier - down) as Tier;
    this.scale = scale;
    return true;
  }
  /** Returns what changed, if anything, after this frame. */
  sample(dt: number): 'scale' | 'tier' | null {
    if (!this.adaptive || dt <= 0) return null;
    // Tab switches and pauses are not rendering cost.
    if (!Number.isFinite(dt) || dt >= 1) return null;
    // A string of sub-4-fps frames still needs help. Limit how much
    // one exceptional frame contributes to the sampling window.
    dt = Math.min(dt, .25);
    if (this.settle > 0) {
      this.settle -= dt;
      return null;
    }
    this.frames.push(dt);
    this.elapsed += dt;
    if (this.elapsed < 1.5) return null;
    const sorted = [...this.frames].sort((a, b) => a - b);
    const slow = sorted[Math.floor(sorted.length * 0.9)];
    this.frames = [];
    this.elapsed = 0;
    if (slow > 0.027) {
      this.calm = 0;
      if (this.scale > 0.6 + 1e-6) {
        this.scale = Math.max(0.6, this.scale - 0.1);
        return 'scale';
      }
      if (this.tier > 0) {
        this.tier = (this.tier - 1) as Tier;
        this.scale = 0.85;
        // Give the new settings a moment before judging them.
        this.settle = 2;
        return 'tier';
      }
      return null;
    }
    if (slow < 0.0185 && this.scale < 1) {
      if (++this.calm >= 3) {
        this.calm = 0;
        this.scale = Math.min(1, this.scale + 0.1);
        return 'scale';
      }
    } else this.calm = 0;
    return null;
  }
}

/** Bound HDR fill cost on Retina displays without blurring the HTML instruments. */
export function sceneRatio(tier: Tier, scale: number, dpr: number, width: number, height: number, auto: boolean) {
  const cap = Math.min(dpr, TIERS.pixelCap[tier]);
  const budget = [950000, 1450000, 1950000][tier];
  return scale * (auto ? Math.min(cap, Math.sqrt(budget / Math.max(width * height, 1))) : cap);
}
