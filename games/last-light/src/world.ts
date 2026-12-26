import { courtyard } from './courtyard';
import { createInstallation } from './installation';
import { bendStatic } from './route-art';
import { FrameHealth } from './frame-health';
import { TrafficArt } from './traffic-art';
import {
  nearestPivot,
  ridgeAt,
  roadWidth,
  routePoint,
  stationAhead,
  toRoute,
  toWorld,
  worldHeight,
} from './routes';
import * as T from 'three';
import { GameEngine } from './engine';
import {
  batch,
  box,
  createClinic,
  createPerson,
  createTruck,
  cylinder,
  disposeArt,
  geometries,
  label,
  material,
  materials,
  mesh,
  texture,
  textures,
} from './art';
import {
  clamp,
  heightAt,
  isMud,
  onBridge,
  rainAt,
  riverLevel,
  riverSpan,
  riverX,
  roadDistance,
  roadX,
  roadY,
  routeX,
  smooth,
  rutDepthAt,
  TERRAIN_OFFSETS,
  type Mission,
} from './missions';
import type { Settings } from './save';
import { sharpenSurfaces, surfaceTexture } from './surfaces';
import { LivingWorld } from './living-world';
import { surfaceAt } from './vehicle';
import { branchSections, roadSections, slideHeight } from './road-sections';
import { flowingWater } from './set-piece-art';
import { beamMode, chapterLook, nightProfile } from './night';
import { createStaff } from './staff';
import { clinicArchitecture } from './clinic-assets';
import { atmosphereUniforms, atmospheric, skyState, type SkyState } from './atmosphere';
import { SkyDome } from './sky-dome';
import { Dust } from './dust';
import { boulderGeometry, moundGeometry, stoneMaterial } from './biome';
import { FloraField, type Planting, type FloraKind } from './flora';
import { GrassField, type Ground } from './grass';
import { createPickup } from './fleet';
import { LUSH, sceneryLayout, villageSites, worldPose, type Post } from './scenery-layout';
import { Birds, Fireflies, mistDecks, ridgelines, routeBounds, Smoke, valleyWater } from './landscape';
import { CameraRig } from './camera-rig';
import { PostFX } from './post';
import { detectTier, deviceHints, sceneRatio, FrameGovernor, TIERS, type Tier } from './quality';
import { CARE_ROOM, createClinicCare } from './clinic-care';
import { ARRIVAL, arrivalShot, stillShot, type ArrivalShot } from './arrival';
import { frameTruck, frameVista, vistaStation } from './cinematography';
import { routeLandmarks } from './landmarks';
import { OPENING_BEATS } from './opening-story';

/** Slow start, quick middle, long gentle landing: the opening crane's pacing. */
const craneEase = (x: number) => 1 - Math.pow(1 - x * x * (3 - 2 * x), 3);

/** Terrain palette, parsed once instead of once per vertex. */
const PALETTE = {
  dry: new T.Color('#a59a60'),
  grass: new T.Color('#62793a'),
  lushGrass: new T.Color('#46682e'),
  earth: new T.Color('#9a6b49'),
  rock: new T.Color('#6f675c'),
  bank: new T.Color('#8a5539'),
  mud: new T.Color('#5a3a27'),
  silt: new T.Color('#4d3a2a'),
  sand: new T.Color('#b7a27a'),
  scar: new T.Color('#7d4a2e'),
  creek: new T.Color('#3f2c20'),
  roadEdge: new T.Color('#94704a'),
};
/**
 * Per-tree colour variation: from cool blue-green to sunny yellow-green, and
 * from shaded to bright. It multiplies the species' own greens, so it stays
 * close to white and never turns the forest khaki.
 */
const TINT_COOL = new T.Color(0.8, 0.97, 0.9),
  TINT_WARM = new T.Color(1.1, 1.04, 0.78);
function foliageTint(hue: number, light: number, out: T.Color) {
  return out.copy(TINT_COOL).lerp(TINT_WARM, hue).multiplyScalar(0.84 + light * 0.32);
}
type Chunk = { mesh: T.Object3D; start: number; end: number; ahead: number; behind: number };
type Knock = { index: number; t: number; vx: number; vz: number; spin: number };

export class GameWorld {
  /** Briefing camera only. Physics, route progress and the reserve remain frozen. */
  openingTime: number | null = null;
  highCamera = false;

  finishOpening() {
    this.openingTime = null;
    this.rig.finishIntro();
  }
  /**
   * Places the arrival camera for one shot of the cinematic. Marks are authored
   * in clinic-local space so every compound frames the same way.
   */
  private arrivalCamera(shot: ArrivalShot, t: number, truck: T.Vector3, forward: T.Vector3, portrait: boolean, still: boolean) {
    const A = ARRIVAL, root = this.clinic.root, W = this.clinic.width;
    const scale = W / 13;
    const local = root.worldToLocal(this.localEye.copy(truck));
    const px = local.x, pz = local.z;
    const toWorld = (x: number, y: number, z: number, out: T.Vector3) => root.localToWorld(out.set(x, y, z));
    const k = (a: number, b: number) => (still ? 1 : smooth(a, b, t));
    if (shot === 'arrive') {
      // A crane from the chase view to beside the truck, the team walking out.
      toWorld(px - 4.8, 2.55, pz + 7.6 - k(0, A.unload) * 1.4, this.eye);
      const chase = this.localAim2.copy(truck).addScaledVector(forward, -8).add(new T.Vector3(0, 4, 0));
      if (!still) this.eye.lerp(chase, 1 - smooth(0, 2.6, t));
      toWorld(px * 0.5 + 0.4, 1.9, pz * 0.45 + 3.5, this.aim);
      if (!still) this.aim.lerp(this.localAim.copy(truck).addScaledVector(forward, 10).setY(truck.y + 0.7), 1 - smooth(0, 2.6, t));
    } else if (shot === 'unload') {
      // Cut on the lift, then track backward with the two carriers.
      const kit = this.kitLocal;
      const radius = portrait ? 7.3 : 4.4;
      if (t < A.crossCourt) {
        const d = k(A.unload,A.crossCourt);
        toWorld(kit.x - radius*(.48-.24*d),2.65-.42*d,kit.z+radius, this.eye);
        toWorld(kit.x,1.42,kit.z-.28,this.aim);
      } else {
        const d = k(A.crossCourt,A.setDown);
        toWorld(kit.x + radius*(.45-.35*d),2.23+.32*d,kit.z+radius*.93,this.eye);
        toWorld(kit.x,1.04,kit.z,this.aim);
      }
    } else if (shot === 'connect') {
      const cx = W * 0.48;
      const d = k(A.connect, A.panels);
      toWorld(cx + 1.56 - d * .46, 1.81 - d * .09, (portrait ? 5.2 : 4.15) - d * .38, this.eye);
      toWorld(cx - 0.05, 1.38, 2.2, this.aim);
    } else if (shot === 'panels') {
      const d = k(A.panels, A.firstLight);
      const reveal = smooth(A.panels + 2.3, A.firstLight + .35, t);
      const radius = (portrait ? 7.8 : 4.0) + reveal * 4.5 * scale;
      toWorld(-1.4 + 2.9*d, 7.92 + reveal*2.8, 1 + radius, this.eye);
      toWorld(0, 5.56 - .6*d, 1.08 - .6*reveal, this.aim);
    } else if (shot === 'inside') {
      // Cut to eye level for the exchange between the family and clinician.
      if (!still && t >= A.devices+.64) {
        const reaction=k(A.devices+.64,A.pullBack);
        toWorld(.61 + reaction*.24,2.02-reaction*.14,portrait ? -.88 : -1.86-reaction*.31,this.eye);
        toWorld(1.14+reaction*.08,1.77+reaction*.06,-3.41,this.aim);
        return;
      }
      const d = k(A.firstLight, A.pullBack);
      toWorld(-1.45 + d * 0.22, 2.42 - d * 0.1, 0.75 - d * 0.5, this.eye);
      // Follow the light up, then settle back on the patient.
      const up = still ? 0 : Math.max(0, 1 - Math.abs(t - (A.lightsOn + 0.9)) / 1.6);
      toWorld(0.6, 1.41 + up * .72, -3.1 + up * 0.8, this.aim);
    } else {
      // Out through the door, across the porch, then a long, low arc that reveals the lit compound.
      const final = portrait ? new T.Vector3(9.6 * scale, 8.2, 30.5) : new T.Vector3(10 * scale, 7.1, 21.8);
      const pts = this.pullCurve.points;
      const set = [
        [-1.23, 2.32, 0.25], [-0.12, 2.08, 1.5], [0.3, 2.12, 4.3], [2.4 * scale, 2.3, 9.6], [6.6 * scale, 4.35, 16.5], [final.x, final.y, final.z],
      ];
      pts.length = set.length;
      set.forEach(([x, y, z], i) => (pts[i] = pts[i] ?? new T.Vector3()).set(x, y, z));
      this.pullCurve.updateArcLengths();
      const x = still ? 1 : smooth(A.pullBack, A.end - 0.4, t);
      const u = 1 - Math.pow(1 - x, 2.2);
      const eye = this.pullCurve.getPointAt(u, this.localAim2);
      root.localToWorld(this.eye.copy(eye));
      const aim = this.localAim.set(0.6, 1.41, -3.1)
        .lerp(this.localAim2.set(0, 2.1, 1.2), smooth(0.02, 0.12, u))
        .lerp(this.localAim2.set(-1.4 * scale, portrait ? 2.6 : 2.2, -0.4), smooth(0.12, 0.6, u));
      root.localToWorld(this.aim.copy(aim));
    }
  }
  renderer: T.WebGLRenderer;
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(56, 1, 0.15, 3200);
  private storyCameraOffset = 0;
  private storyCameraOffsetY = 0;
  private openingShot: 'care' | 'road' | 'kit' | null = null;

  private careLight = 0;
  private clinicInitialized = false;
  private exposureAdapt = 1;
  private bloomAdapt = 1;
  private scratchForward = new T.Vector3();
  private tailLocal = new T.Vector3();
  private cabinetLocal = new T.Vector3();
  private kitLocal = new T.Vector3();
  private kitWorld = new T.Vector3();
  private kitTangentWorld = new T.Vector3();
  private kitPerp = new T.Vector3();
  private gripWorld = new T.Vector3();
  private gripLocal = new T.Vector3();
  private lookTarget = new T.Vector3();
  private localEye = new T.Vector3();
  private localAim = new T.Vector3();
  private localAim2 = new T.Vector3();
  /** Opening: courtyard → porch → through the door → the bedside. Clinic-local. */
  private careCurve = new T.CatmullRomCurve3([
    new T.Vector3(-8.6, 5.3, 21),
    new T.Vector3(-5.2, 3.4, 13),
    new T.Vector3(-2.3, 2.5, 7.4),
    new T.Vector3(-0.3, 2.1, 3.1),
    new T.Vector3(0.0, 2.03, 1.45),
    new T.Vector3(-0.05, 2.06, 0.6),
    new T.Vector3(0.25, 2.12, 0.15),
  ], false, 'centripetal');
  /** Arrival: bedside → door → courtyard → the whole compound. Clinic-local; set per chapter. */
  private pullCurve = new T.CatmullRomCurve3([new T.Vector3()], false, 'centripetal');
  private care: ReturnType<typeof createClinicCare>;
  truck: ReturnType<typeof createTruck>;
  clinic: ReturnType<typeof createClinic>;
  people: ReturnType<typeof createPerson>[] = [];
  sun = new T.DirectionalLight();
  rain: T.LineSegments;
  rainData: Float32Array;
  dust: Dust;
  headlights: T.SpotLight[] = [];
  private cargoRest = new T.Vector3(0,1.29,-1.58);
  private resizeObserver: ResizeObserver;
  private clock = 0;
  private aim = new T.Vector3();
  private eye = new T.Vector3();
  private sky: T.Mesh;
  private skyScene = new T.Scene();
  private dome!: SkyDome;
  private skyAt = 0;
  /** Racing takes over the camera and adds its own cast to the same world. */
  director: ((camera: T.PerspectiveCamera, dt: number, position: T.Vector3, heading: number) => void) | null = null;
  extra: ((dt: number, alpha: number) => void) | null = null;
  /** Every lamp of the compound. Lights cost every pixel on screen, so they join only near the clinic. */
  private clinicLamps: T.Light[] = [];
  private lampsOn = true;
  private setClinicLamps(on: boolean) {
    if (on === this.lampsOn) return;
    this.lampsOn = on;
    for (const lamp of this.clinicLamps) lamp.visible = on;
  }
  private moon: T.Mesh;
  /** Rendering tier chosen for this drive (and lowered by the governor if needed). */
  tier: Tier = 2;
  governor: FrameGovernor;
  private pendingGraphics: 'scale' | 'tier' | null = null;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private get low() {
    return this.tier === 0;
  }
  private terrainMeshes: T.Object3D[] = [];
  private builtTier: Tier = 2;
  frames = new FrameHealth();
  private trafficArt: TrafficArt;
  private disposed = false;
  private environmentTarget: T.WebGLRenderTarget | null = null;
  private garden: ReturnType<typeof courtyard>;
  private installation: ReturnType<typeof createInstallation>;

  private living: LivingWorld;
  private windTime = { value: 0 };
  private chunks: Chunk[] = [];
  private ground!: Ground;
  private flora!: FloraField;
  private grass!: GrassField;
  private water: T.Mesh | null = null;
  private staff: ReturnType<typeof createStaff>[] = [];
  private moonFill: T.HemisphereLight;
  private clinicWingGlow: T.MeshStandardMaterial[] = [];
  private speedFov = 56;
  private currentPose = new T.Vector3();
  private currentOrientation = new T.Quaternion();
  private renderedPosition = new T.Vector3();
  private renderedRotation = new T.Quaternion();
  private forward = new T.Vector3();
  private skyNow: SkyState;
  private rig = new CameraRig();
  private post: PostFX;
  private birds!: Birds;
  private fireflies!: Fireflies;
  private smoke!: Smoke;
  private posts: Post[] = [];
  private postMeshes: T.InstancedMesh[] = [];
  private postRest: T.Matrix4[] = [];
  private signGroups = new Map<number, T.Group>();
  private knocks: Knock[] = [];
  private seenKnocks = 0;
  private seenImpacts = 0;
  private seenContacts = 0;
  private burst = 0;
  private waterLevel = 0;
  private scratchColor = new T.Color();
  private greenColor = new T.Color();
  performance = { p95: 0, fps: 0, calls: 0, triangles: 0 };
  constructor(
    public canvas: HTMLCanvasElement,
    public engine: GameEngine,
    public settings: Settings,
  ) {
    const m = engine.mission;
    const night = nightProfile(m);
    const look = chapterLook(m);
    this.skyNow = skyState(m, 0);
    // Different courtyard approaches converge on the same open doorway.
    const [x, y, z] = [[-9, 6, 21], [8, 3, 18], [-12, 4, 17], [4, 12, 24], [13, 7, 21]][m.id];
    this.careCurve.points[0].set(x, y, z);
    this.careCurve.points[1].set(x * .55, 2.5 + y * .2, 12);
    this.careCurve.points[2].x = x * .17;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.tier = detectTier(settings, deviceHints(this.renderer.getContext()));
    this.builtTier = this.tier;
    this.governor = new FrameGovernor(this.tier, settings.quality === 'auto');
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    // Tone mapping happens in the final pass; the scene itself stays linear.
    this.renderer.toneMapping = T.NoToneMapping;
    this.renderer.toneMappingExposure = this.skyNow.exposure;
    atmosphereUniforms.uCloud.value = look.cloud;
    atmosphereUniforms.uStorm.value = look.storm;
    atmosphereUniforms.uMist.value = look.mist;
    atmosphereUniforms.uHaze.value = look.haze;
    this.scene.fog = new T.FogExp2(this.skyNow.fog, 0.00135);
    this.moonFill = new T.HemisphereLight(this.skyNow.hemiSky, this.skyNow.hemiGround, this.skyNow.hemiIntensity);
    this.scene.add(this.moonFill);
    this.sun.castShadow = true;
    // Keep the same shadow shader throughout an auto-quality drive.
    const shadow = TIERS.shadowMap[settings.quality === 'auto' ? Math.min(1, this.tier) : this.tier];
    this.sun.shadow.mapSize.set(shadow, shadow);
    this.sun.shadow.camera.left = -62;
    this.sun.shadow.camera.right = 62;
    this.sun.shadow.camera.top = 62;
    this.sun.shadow.camera.bottom = -62;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 420;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.scene.add(this.sun, this.sun.target);
    // The sky dome lives in its own scene too, so it can be baked into reflections.
    const skyGeo = new T.SphereGeometry(2400, 48, 24);
    geometries.add(skyGeo);
    this.dome = new SkyDome(this.tier, skyGeo);
    this.sky = this.dome.mesh;
    this.scene.add(this.sky);
    this.skyScene.add(new T.Mesh(skyGeo, this.dome.material));
    const moonMat = new T.MeshBasicMaterial({ color: '#e6eef2', fog: false, transparent: true });
    materials.add(moonMat);
    this.moon = mesh(new T.SphereGeometry(26, 20, 12), moonMat, this.sky, -0.45 * 2000, 0.72 * 2000, -0.55 * 2000);
    this.moon.castShadow = false;
    this.moon.receiveShadow = false;

    const staticStart = this.scene.children.length;
    this.buildTerrain(m);
    for (const object of this.scene.children.slice(staticStart))
      bendStatic(object, m);
    // Everything below is authored directly in world coordinates.
    this.buildRoute(m);
    this.buildNature(m);
    this.buildLandscape(m, look);
    if (!m.race) this.scene.add(routeLandmarks(m));
    this.living = new LivingWorld(m, engine.encounters, this.low);
    this.scene.add(this.living.group);
    this.trafficArt = new TrafficArt(engine.traffic, this.low);
    this.scene.add(this.trafficArt.group);
    this.truck = createTruck(this.low, createPickup);
    this.scene.add(this.truck.root);
    // One wide beam from between the lamps: the pair overlaps into the same pool within a few metres.
    for (const x of [0]) {
      const light = new T.SpotLight(
        '#fff0cc',
        290,
        night.beam,
        0.38,
        0.55,
        1.25,
      );
      light.position.set(x, 0.66, 2.3);
      light.target.position.set(x, -0.5, 55);
      light.castShadow = settings.quality !== 'auto' && TIERS.headlightShadows[this.tier];
      light.shadow.mapSize.set(this.low ? 512 : 1024, this.low ? 512 : 1024);
      light.shadow.camera.near = 0.3;
      light.shadow.camera.far = night.beam;
      light.shadow.bias = -0.0003;
      light.shadow.normalBias = 0.035;
      this.truck.root.add(light, light.target);
      this.headlights.push(light);
    }
    this.clinic = createClinic(m.place, m.id === 4, m.id);
    this.clinic.root.position.set(0, roadY(m, m.length), m.length + 19);
    this.clinic.root.rotation.y = Math.PI;
    this.garden = courtyard(this.clinic.width,m.id);
    this.clinic.root.add(this.garden.root);
    this.installation = createInstallation(this.clinic.root, this.clinic.roofPanels, m.id === 4);
    const architecture = clinicArchitecture(m.id);
    this.clinic.root.add(architecture.root);
    this.care = createClinicCare(m.id, this.clinic.width);
    this.care.lights.forEach((light) => this.clinic.root.add(light));
    // The centre-room clinic light doubles as the care room's ceiling light.
    this.clinic.interiorLights[2].position.set(CARE_ROOM.ceiling.x, CARE_ROOM.ceiling.y - 0.6, CARE_ROOM.ceiling.z + 0.8);
    this.clinic.root.add(this.care.root);
    this.clinicWingGlow = architecture.glow;
    this.scene.add(this.clinic.root);
    for (let i = 0; i < 7; i++) {
      const p = createPerson(
        [
          '#e5e2ca',
          '#d3bf84',
          '#aab9ad',
          '#bb743f',
          '#58847c',
          '#d6a36b',
          '#d5ddd1',
        ][i],
        i % 2 ? '#61412c' : '#7b5239',
        [1.03,.96,1,.93,1.05,.72,.89][i],
      );
      p.group.position.set(
        (i % 2 ? 1 : -1) * (3.2 + Math.floor(i / 2) * 1.25),
        roadY(m, m.length),
        m.length + 10 + (i % 3),
      );
      this.people.push(p);
      const actor = createStaff(
        [
          '#b7d4c6',
          '#507d83',
          '#d1ba8c',
          '#7098a0',
          '#b78259',
          '#d6bc82',
          '#c4cbc2',
        ][i],
        i % 2 ? '#61412c' : '#7b5239',
        [1.03,.96,1,.93,1.05,.72,.89][i],
        { LightBlue: ['#384657','#244944','#80393a','#65402c','#243b48','#206d78','#91542d'][i] },
        (['braids','crop','wrap','silver','bun','coils','crew'] as const)[i],
      );
      this.staff.push(actor);
      if (actor) this.scene.add(actor.group);
      this.scene.add(p.group);
    }
    // The delivery bay uses world geometry, so it remains legible without HUD colour.
    const bay = new T.Group();
    const bayMat = material('#d5c890');
    for (const side of [-1, 1])
      for (const z of [m.length - 6, m.length + 5]) {
        box(
          bay,
          bayMat,
          side * 5,
          heightAt(m, side * 5, z) + 0.03,
          z,
          1.1,
          0.035,
          0.15,
        );
        box(
          bay,
          bayMat,
          side * 5,
          heightAt(m, side * 5, z) + 0.03,
          z,
          0.15,
          0.035,
          1.1,
        );
      }
    this.scene.add(batch(bay));
    this.rainData = new Float32Array(TIERS.rain[this.tier] * 6);
    const rainGeo = new T.BufferGeometry();
    rainGeo.setAttribute('position', new T.BufferAttribute(this.rainData, 3));
    geometries.add(rainGeo);
    const rainMat = new T.LineBasicMaterial({
      color: '#b0d0d0',
      transparent: true,
      opacity: Math.max(m.rain, m.rainStart ?? 0) * 0.27,
      depthWrite: false,
    });
    materials.add(rainMat);
    this.rain = new T.LineSegments(rainGeo, rainMat);
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
    this.dust = new Dust([90, 220, 420][this.tier], { sun: this.sun, sky: this.moonFill });
    this.scene.add(this.dust.mesh);
    // The automatic profile uses edge filtering. Four samples on both HDR
    // ping-pong buffers make every pass expensive on high-DPI screens.
    const profile = settings.quality === 'auto' && this.tier === 2 ? 1 : this.tier;
    this.post = new PostFX(this.renderer, this.scene, this.camera, TIERS.post[profile]);
    this.scene.traverse((o) => {
      const mat = (o as T.Mesh).material;
      if (Array.isArray(mat)) mat.forEach(atmospheric);
      else if (mat) atmospheric(mat);
    });
    this.applySky(0);
    this.dome.update(this.renderer, true);
    this.bakeSky();
    this.clinic.root.traverse((o) => { if ((o as T.Light).isLight) this.clinicLamps.push(o as T.Light); });
    if (import.meta.env.DEV) Object.assign(window as any, { __lastLight: this, __atm: atmospheric, __T: T });
    this.renderer.info.autoReset = false;
    // Resizing clears WebGL's drawing buffer. Always replace that cleared frame,
    // even if gameplay is paused or a static briefing has stopped the RAF render.
    this.resizeObserver = new ResizeObserver(() => { if (this.resize()) this.render(0); });
    this.resizeObserver.observe(canvas);
    this.resize();
  }
  /** Device pixels per CSS pixel: the tier's cap, scaled down when frames run long. */
  private pixelRatio() {
    return sceneRatio(this.tier, this.governor.scale, devicePixelRatio || 1,
      this.viewportWidth || this.canvas.clientWidth, this.viewportHeight || this.canvas.clientHeight,
      this.settings.quality === 'auto');
  }
  private applyResolution() {
    // Keep the displayed canvas intact. Scale only the offscreen scene buffers;
    // the final pass upsamples into the stable canvas without exposing a clear.
    this.post.setSize(this.canvas.clientWidth, this.canvas.clientHeight, this.pixelRatio());
  }
  /** Step the costly features down to the governor's tier, in place. */
  private applyTier() {
    const tier = this.tier;
    if (tier === 0 || this.settings.quality !== 'auto') {
      this.post.dispose();
      this.post = new PostFX(this.renderer, this.scene, this.camera, TIERS.post[tier]);
    }
    const size = TIERS.shadowMap[tier];
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.set(size, size);
    }
    for (const mesh of this.terrainMeshes) mesh.castShadow = TIERS.terrainShadows[tier];
    this.headlights.forEach((light, i) => (light.castShadow = i === 0 && this.settings.quality !== 'auto' && TIERS.headlightShadows[tier]));
    this.grass.setDensity(Math.min(1, TIERS.grass[tier] / TIERS.grass[this.builtTier]));
    this.applyResolution();
  }
  /**
   * Compile every shader the drive needs before the first frame. The scene
   * renders into the post-processing target, so the programs are compiled for
   * that target (compiling for the screen instead built a second, unused set).
   * Where the browser can compile in parallel, this runs off the main thread
   * and the loading screen stays responsive.
   */
  async prepare() {
    // Let the optional textures decode during shader warmup and the briefing,
    // without delaying the first frame or scheduling a burst during driving.
    if (this.tier > 0) void sharpenSurfaces();
    const target = this.post.target;
    this.renderer.setRenderTarget(target);
    try {
      // compileAsync keeps polling released material properties if a drive is
      // replaced during loading. Submit the same programs, then poll the GPU
      // directly so leaving the game cancels the wait before the next query.
      // Both sets of shaders: the open road, and the compound with all its lamps.
      this.setClinicLamps(true);
      this.renderer.compile(this.scene, this.camera);
      this.setClinicLamps(false);
      this.renderer.compile(this.scene, this.camera);
    } catch {
      /* The first frame compiles whatever remains. */
    } finally {
      this.renderer.setRenderTarget(null);
    }
    const gl = this.renderer.getContext();
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    if (parallel) {
      const deadline = performance.now() + 4000;
      while (!this.disposed && !gl.isContextLost() && performance.now() < deadline) {
        const pending = this.renderer.info.programs?.some(({ program }) =>
          program && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
        if (!pending) break;
        await new Promise(resolve => setTimeout(resolve, 12));
      }
    }
    if (this.disposed || gl.isContextLost()) return;
    this.warm();
    this.render(0);
    if (this.settings.quality === 'auto') this.calibrate(gl);
  }
  /**
   * Draws the entire road once, into a corner nobody sees. Browsers send meshes
   * and textures to the graphics chip on first use, and finish building each
   * shader then too; left alone, that lands as a hitch when the next village,
   * herd or clinic comes into view.
   */
  private warm() {
    const culled: T.Object3D[] = [], hidden: T.Object3D[] = [], r = this.renderer, target = this.post.target;
    this.scene.traverse((o) => {
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
      if (!o.visible && !(o as T.Light).isLight) { hidden.push(o); o.visible = true; }
    });
    target.viewport.set(0, 0, 8, 8);
    r.setRenderTarget(target);
    try {
      for (const lamps of this.engine.mission.race ? [false] : [true, false]) { this.setClinicLamps(lamps); r.render(this.scene, this.camera); }
    } finally {
      target.viewport.set(0, 0, target.width, target.height);
      r.setRenderTarget(null);
      for (const o of culled) o.frustumCulled = true;
      for (const o of hidden) o.visible = false;
    }
  }
  /** Times a few finished frames behind the loading screen, so a slower device starts smooth instead of finding out on the road. */
  private calibrate(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    const pixel = new Uint8Array(4), costs: number[] = [], finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    this.render(0); finish();
    for (let i = 0; i < 4; i++) {
      const start = performance.now();
      this.render(0); finish();
      costs.push(performance.now() - start);
      if (costs[i] > 150) break;
    }
    costs.sort((a, b) => a - b);
    if (!this.governor.begin(costs[Math.floor((costs.length - 1) / 2)])) return;
    if (this.governor.tier !== this.tier) { this.tier = this.governor.tier; this.applyTier(); } else this.applyResolution();
    this.render(0);
  }
  private resize() {
    const width = this.canvas.clientWidth,
      height = this.canvas.clientHeight;
    if (!width || !height || (width === this.viewportWidth && height === this.viewportHeight)) return false;
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    if (this.storyCameraOffset !== 0 || this.storyCameraOffsetY !== 0)
      this.camera.setViewOffset(width, height, this.storyCameraOffset * width, this.storyCameraOffsetY * height, width, height);
    this.camera.fov = width < height ? 65 : 56;
    this.speedFov = this.camera.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.post?.setSize(width, height, this.pixelRatio());
    return true;
  }
  // WebGL recreates buffers on demand, but generated reflections and the
  // shadow configuration need to be rebuilt after a GPU context reset.
  restoreGraphics() {
    if (this.disposed) return;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.environmentTarget?.dispose();
    this.dome.update(this.renderer, true);
    this.bakeSky();
    this.render(0);
  }
  /** Bake reflections on load. Direct light, fog and sky still track the drive. */
  private bakeSky() {
    const pmrem = new T.PMREMGenerator(this.renderer);
    try {
      this.environmentTarget = pmrem.fromScene(this.skyScene, 0, 1, 3000, { size: 64 });
      this.scene.environment = this.environmentTarget.texture;
    } finally {
      pmrem.dispose();
    }
  }
  private applySky(progress: number) {
    const m = this.engine.mission;
    const s = skyState(m, progress, this.skyNow);
    const u = atmosphereUniforms;
    u.uSunDir.value.copy(s.sunDir);
    u.uSunColor.value.copy(s.sunColor);
    u.uZenith.value.copy(s.zenith);
    u.uHorizon.value.copy(s.horizon);
    u.uDark.value = s.darkness;
    (this.scene.fog as T.FogExp2).color.copy(s.fog);
    this.sun.color.copy(s.lightColor);
    this.moonFill.color.copy(s.hemiSky);
    this.moonFill.groundColor.copy(s.hemiGround);
    this.scene.environmentIntensity = 0.5 * (1 - s.darkness * 0.75);
    u.uSkyFill.value.copy(s.zenith).lerp(s.horizon, 0.55).multiplyScalar(this.scene.environmentIntensity * 0.8);
    (this.moon.material as T.MeshBasicMaterial).opacity = smooth(0.3, 0.8, s.darkness);
    this.moon.visible = s.darkness > 0.3;
    return s;
  }
  private terrainColor(
    m: Mission,
    lx: number,
    lz: number,
    y: number,
    normalY: number,
    out: T.Color,
  ) {
    const lush = LUSH[m.id] ?? 0.5;
    const d = roadDistance(m, lx, lz);
    const width = roadWidth(m, lz);
    const n1 = valueNoise(lx * 0.018, lz * 0.018) * 2 - 1;
    const n2 = (valueNoise(lx * 0.11 + 31, lz * 0.11) * 0.6 + valueNoise(lx * 0.37, lz * 0.37 + 7) * 0.4) * 2 - 1;
    const dry = this.scratchColor.copy(PALETTE.dry);
    const green = this.greenColor.copy(PALETTE.grass).lerp(PALETTE.lushGrass, lush);
    out.copy(dry).lerp(green, clamp(0.5 + lush * 0.6 + n1 * 0.4, 0, 1));
    // Laterite shoulders and bare patches.
    const earth = PALETTE.earth;
    const verge = 1 - smooth(width + 0.4, width + 4.5 + n2 * 1.5, d);
    const bare = smooth(0.45, 0.85, n2 * 0.5 + 0.5) * 0.45 * (1 - lush * 0.6);
    out.lerp(earth, clamp(verge * 0.92 + bare, 0, 1));
    // Steep faces expose earth; the ridge's abyss is rock.
    const slope = 1 - normalY;
    const cliff = ridgeAt(m, lz) > 0.2 && y < roadY(m, lz) - 3;
    out.lerp(cliff ? PALETTE.rock : PALETTE.bank, smooth(0.28, 0.62, slope) * (cliff ? 0.95 : 0.75));
    // Wet mud where the mission says so.
    if (isMud(m, lx, lz)) out.lerp(PALETTE.mud, 0.5 * (1 - smooth(5, 9, Math.abs(lx - roadX(m, lz)))));
    // River banks: dark wet silt at the water, pale sand a little higher.
    const river = riverX(m, lz);
    if (river !== null && m.river) {
      const across = Math.abs(lx - river) - m.river.width / 2;
      const level = riverLevel(m, lz);
      out.lerp(PALETTE.silt, (1 - smooth(-1, 3, across)) * smooth(level + 2.5, level - 0.5, y) * 0.9);
      out.lerp(PALETTE.sand, smooth(-0.5, 2, across) * (1 - smooth(3, 9, across)) * 0.55);
    }
    // A landslide leaves raw red earth on the slope above it.
    for (const s of roadSections(m)) {
      if (s.kind !== 'landslide') continue;
      const lateral = (lx - roadX(m, lz)) * s.safeSide;
      const along = Math.abs(lz - s.z);
      const scar = (1 - smooth(s.length / 2 - 2, s.length / 2 + 10 + Math.max(0, -lateral - 6) * 0.4, along)) * (1 - smooth(0.5, 1.5, lateral)) * (1 - smooth(22, 40, -lateral));
      out.lerp(PALETTE.scar, scar * 0.85);
    }
    // The creek bed under the plank crossing.
    for (const s of roadSections(m)) {
      if (s.kind !== 'planks') continue;
      if (Math.abs(lz - s.z) < s.length / 2 + 1 && Math.abs(lx - roadX(m, lz)) < 12.5) out.lerp(PALETTE.creek, 0.7);
    }
    out.multiplyScalar(0.88 + n2 * 0.08);
    return out;
  }
  private detailShader(mat: T.MeshStandardMaterial, key: string, extra?: (shader: any) => void) {
    // Hue comes from the painted ground; the photographs add their light and dark at
    // three scales, turned against each other so the repeat never lines up.
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying vec3 vGround;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;');
      shader.fragmentShader = `varying vec3 vGround;
        float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float gn(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1,0)), u.x), mix(gh(i + vec2(0,1)), gh(i + vec2(1,1)), u.x), u.y); }
        /** Scattered stones: height of the nearest one, and its own shade. */
        vec3 stones(vec2 p, float amount){ vec2 i = floor(p), f = fract(p); vec3 best = vec3(0.);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), c = i + o; float k = gh(c + 19.); if (k > amount) continue;
            vec2 d = o + .2 + .6 * vec2(gh(c), gh(c + 7.)) - f; d *= mat2(.9, .43, -.43, .9); d.x *= 1. + k * 1.2; float r = .16 + .30 * gh(c + 3.), h = 1. - dot(d, d) / (r * r); if (h > best.x) best = vec3(h, gh(c + 11.), k); }
          return best; }
        float groundLight;\n` + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `groundLight = 1.;
        #ifdef USE_MAP
          vec2 turned = mat2(.788, .616, -.616, .788) * vMapUv;
          vec3 a = texture2D(map, vMapUv).rgb, b = texture2D(map, turned * .271 + vec2(.37, .11)).rgb, c = texture2D(map, turned.yx * 1.93).rgb;
          float la = dot(a, vec3(.299, .587, .114)), lb = dot(b, vec3(.299, .587, .114)), lc = dot(c, vec3(.299, .587, .114));
          groundLight = clamp((la * .42 + lb * .30 + lc * .28) / .115, .22, 2.6);
          vec3 hueShift = mix(vec3(1.), a / max(la, .02), .30);
          diffuseColor.rgb *= mix(1., groundLight, .88) * hueShift;
          float broad = gn(vGround.xz * .045) * .6 + gn(vGround.xz * .21) * .4;
          diffuseColor.rgb *= .80 + broad * .40;
        #endif`,
      );
      extra?.(shader);
    };
    mat.customProgramCacheKey = () => key;
  }
  private buildTerrain(m: Mission) {
    const full = this.engine.terrain;
    // The render mesh drops every other column away from the road (the road
    // mesh covers the centre). Only the riverbed below the deck is visual.
    const keep = TERRAIN_OFFSETS.map((o, i) => (Math.abs(o) <= 8 || i % 2 === 0 ? i : -1)).filter((i) => i >= 0);
    const cols = keep.length,
      rows = full.rows;
    const vertices = new Float32Array((rows + 1) * cols * 3);
    const indices: number[] = [];
    for (let j = 0; j <= rows; j++)
      keep.forEach((c, k) => {
        const from = (j * full.cols + c) * 3;
        const to = (j * cols + k) * 3;
        vertices.set(full.vertices.subarray(from, from + 3), to);
        // The collider has a continuous strip under the planks. Lower only
        // the visual riverbed so the water actually flows under the span.
        const z = vertices[to + 2];
        if (m.river && m.bridge && z > m.bridge[0] && z < m.bridge[1]) {
          const x = vertices[to], d = Math.abs(x - riverX(m, z)!);
          const half = m.river.width / 2;
          const channel = (1 - smooth(half - 1, half + 2, d)) * smooth(5, 8, Math.abs(x - routeX(m, z, true)));
          vertices[to + 1] = T.MathUtils.lerp(vertices[to+1], riverLevel(m,z) - 1.7, channel);
        }
        if (k < cols - 1 && j < rows) {
          const a = j * cols + k;
          indices.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
        }
      });
    const data = { vertices, indices: new Uint32Array(indices), cols, rows };
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      'position',
      new T.BufferAttribute(data.vertices, 3),
    );
    geometry.setIndex(new T.BufferAttribute(data.indices, 1));
    geometry.computeVertexNormals();
    const count = data.vertices.length / 3;
    const uv = new Float32Array(count * 2),
      colors = new Float32Array(count * 3);
    const normals = geometry.attributes.normal;
    const c = new T.Color();
    const heights: number[] = [];
    for (let i = 0; i < count; i++) {
      const x = data.vertices[i * 3],
        y = data.vertices[i * 3 + 1],
        z = data.vertices[i * 3 + 2];
      uv[i * 2] = x * 0.21;
      uv[i * 2 + 1] = z * 0.21;
      const logical = toRoute(m, x, z);
      this.terrainColor(m, logical.x, logical.z, y, normals.getY(i), c);
      colors.set([c.r, c.g, c.b], i * 3);
      if (i % 7 === 0) heights.push(y);
    }
    heights.sort((a, b) => a - b);
    let minRoad = Infinity;
    for (let s = -40; s < m.length + 40; s += 5) minRoad = Math.min(minRoad, roadY(m, s));
    this.waterLevel = Math.min(heights[Math.floor(heights.length * 0.07)] + 2, minRoad - 14);
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    const mat = material('#ffffff', 0.95);
    mat.map = surfaceTexture('ground-color') || texture('grass');
    mat.normalMap = surfaceTexture('ground-normal') || null;
    mat.normalScale.set(0.5, 0.5);
    textures.add(mat.map);
    if (mat.normalMap) textures.add(mat.normalMap);
    mat.vertexColors = true;
    this.detailShader(mat, 'terrain-detail');
    this.ground = { positions: data.vertices, colors, normals: normals.array, offsets: keep.map((i) => TERRAIN_OFFSETS[i]), cols, rows, first: -60 };
    this.addTerrainChunks(geometry, mat, data.cols, data.rows, true);
    for (const section of [
      { from: -30, to: m.length + 12, alt: false },
      ...branchSections(m).map(([from, to]) => ({ from, to, alt: true })),
    ]) {
      const alt = section.alt;
      const geo = new T.BufferGeometry(),
        p: number[] = [],
        u: number[] = [],
        colors: number[] = [],
        wet: number[] = [],
        lateral: number[] = [],
        idx: number[] = [];
      const start = section.from,
        end = section.to;
      // Kongo laterite: a vivid red-orange road, packed darker in the wheel tracks.
      const laterite = new T.Color('#a97a56'),
        packed = new T.Color('#8b6042'),
        crown = new T.Color('#b88f69'),
        mud = new T.Color('#5d3c28'),
        freshEarth = new T.Color('#74452b'),
        creekBed = new T.Color('#3f2c20');
      const slides = roadSections(m).filter((s) => s.kind === 'landslide'),
        creeks = roadSections(m).filter((s) => s.kind === 'planks');
      for (let z = start, j = 0; z <= end; z += 1, j++) {
        const width =
          onBridge(m, z) && !alt ? 2.5 : alt ? 4.8 : roadWidth(m, z);
        for (let i = 0; i < 25; i++) {
          const across = (i / 24) * 2 - 1;
          const x = routeX(m, z, alt) + across * width;
          const underPlanks =
            !alt && creeks.some((sec) => Math.abs(z - sec.z) < sec.length / 2 + 1.2);
          p.push(x, heightAt(m, x, z) + (underPlanks ? -0.2 : 0.055), z);
          u.push((x - roadX(m, z)) * 0.5, z * 0.5);
          lateral.push(across);
          const muddy = isMud(m, x, z),
            depth = rutDepthAt(m, x, z);
          const track = Math.exp(
            -Math.pow((Math.abs(x - routeX(m, z, alt)) - 1.1) / 0.55, 2),
          );
          const edge = smooth(0.78, 1, Math.abs(across));
          const offset = x - roadX(m, z);
          const slide = alt
            ? 0
            : slides.reduce((h, sec) => Math.max(h, slideHeight(sec, offset, z)), 0);
          const creek =
            !alt && creeks.some((sec) => Math.abs(z - sec.z) < sec.length / 2 + 1.2);
          const color = c
            .copy(laterite)
            .lerp(crown, (1 - Math.abs(across)) * 0.35)
            .lerp(packed, track * 0.55)
            .lerp(mud, muddy ? 0.65 : 0)
            .lerp(PALETTE.roadEdge, edge * 0.35)
            .lerp(freshEarth, smooth(0.02, 0.35, slide) * 0.85)
            .lerp(creekBed, creek ? 0.75 : 0)
            .multiplyScalar(1 - depth * 1.6);
          colors.push(color.r, color.g, color.b);
          wet.push(Math.max(surfaceAt(m, x, z).wet, depth > 0.05 ? 0.6 : 0, creek ? 1 : 0, slide > 0.05 ? 0.5 : 0));
          if (i < 24 && z + 1 <= end) {
            const a = j * 25 + i;
            idx.push(a, a + 25, a + 1, a + 1, a + 25, a + 26);
          }
        }
      }
      geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
      geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      geo.setAttribute('wetness', new T.Float32BufferAttribute(wet, 1));
      geo.setAttribute('across', new T.Float32BufferAttribute(lateral, 1));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const dirt = material('#ffffff', 0.92);
      dirt.polygonOffset = true;
      dirt.polygonOffsetFactor = dirt.polygonOffsetUnits = -1;
      dirt.vertexColors = true;
      dirt.map = surfaceTexture('road-color') || texture('earth');
      dirt.normalMap = surfaceTexture('road-normal') || null;
      dirt.normalScale.set(0.42, 0.42);
      dirt.envMapIntensity = 0.85;
      this.detailShader(dirt, 'laterite-road', (shader) => {
        shader.vertexShader =
          'attribute float wetness; attribute float across; varying float vWet, vAcross;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wetness; vAcross = across;');
        shader.fragmentShader =
          'varying float vWet, vAcross; float puddle; vec3 gravel; float gravelNear;\n' +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              float away = length(vGround - cameraPosition), edge = abs(vAcross);
              // Traffic polishes two pale tracks and throws the loose stone to the crown and the verges.
              float wander = (gn(vGround.xz * .11) - .5) * .16, track = exp(-pow((edge - .36 - wander) / .13, 2.));
              float loose = clamp(smoothstep(.55, .95, edge) + (1. - smoothstep(.0, .16, edge + wander)) * .55 + (gn(vGround.xz * .7) - .5) * .5, 0., 1.);
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.13, 1.12, 1.10), track * (1. - vWet));
              gravelNear = 1. - smoothstep(14., 34., away); gravel = vec3(0.);
              if (gravelNear > 0.) {
                vec3 g1 = stones(vGround.xz * 8., loose * .42), g2 = stones(vGround.xz * 23. + 5., .10 + loose * .55); gravel = g1.x > g2.x * .7 ? g1 : g2 * vec3(.7, 1., 1.);
                float on = smoothstep(.0, .22, gravel.x) * gravelNear;
                vec3 rock = mix(diffuseColor.rgb * vec3(.62, .62, .66), diffuseColor.rgb * vec3(1.18, 1.22, 1.28) + .025, gravel.y) * (.70 + .42 * gravel.x);
                diffuseColor.rgb = mix(diffuseColor.rgb, rock, on * .85);
              }
              // Washboard ripples on the fast stretches, and a soft crumbling margin.
              diffuseColor.rgb *= 1. - .07 * track * sin(vGround.z * 9.5 + vGround.x * 1.3 + gn(vGround.xz * .5) * 4.) * (1. - smoothstep(8., 30., away));
              float puddleNoise = gn(vGround.xz * .32) * .65 + gn(vGround.xz * 1.1) * .35;
              puddle = smoothstep(.56, .64, puddleNoise) * smoothstep(.3, .75, vWet);
              diffuseColor.rgb *= 1. - vWet * .34 - puddle * .42;`,
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
              roughnessFactor = mix(roughnessFactor, .42, vWet * .55); roughnessFactor = mix(roughnessFactor, .05, puddle);`,
            )
            .replace(
              '#include <normal_fragment_maps>',
              `#include <normal_fragment_maps>
              if (gravelNear > 0. && gravel.x > 0.) { vec3 q = dFdx(vViewPosition), w = dFdy(vViewPosition); float hx = dFdx(gravel.x), hy = dFdy(gravel.x); vec3 r1 = cross(w, normal), r2 = cross(normal, q); float det = dot(q, r1); vec3 slope = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal + slope * .018 * gravelNear); }
              normal = normalize(mix(normal, nonPerturbedNormal, puddle * .94));`,
            );
      });
      textures.add(dirt.map);
      if (dirt.normalMap) textures.add(dirt.normalMap);
      this.addTerrainChunks(geo, dirt, 25, Math.floor(end - start));
    }
    const patches = new T.Group(),
      puddleMat = material('#3a2216', 0.05);
    puddleMat.envMapIntensity = 1.4;
    // Small puddles occupy real depressions and mirror the sky.
    for (const o of this.engine.obstacles)
      if (o.kind === 'rut' && m.rain > 0.1) {
        const puddle = mesh(
          new T.CircleGeometry(o.radius * 0.58, 20),
          puddleMat,
          patches,
          o.x,
          heightAt(m, o.x, o.z) + 0.065,
          o.z,
        );
        puddle.rotation.x = -Math.PI / 2;
        puddle.scale.y = 1.65;
        puddle.castShadow = false;
      }
    const stone = material('#8d8474', 0.85);
    for (const o of this.engine.obstacles) {
      if (o.kind === 'rut') continue;
      else if (o.kind === 'rock') {
        const r = mesh(new T.IcosahedronGeometry(o.radius, 1), stone, patches, o.x, heightAt(m, o.x, o.z), o.z);
        r.scale.set(1, 0.8, 1.1);
      } else {
        const tree = cylinder(
          patches,
          material('#5a4533'),
          o.x,
          heightAt(m, o.x, o.z) + 0.4,
          o.z,
          0.36,
          0.5,
          4,
        );
        tree.rotation.z = 1.32;
      }
    }
    this.scene.add(batch(patches));
    if (m.bridge && !m.river) {
      const water = material('#294a4a', 0.06, 0.1);
      water.envMapIntensity = 1.5;
      const mid = (m.bridge[0] + m.bridge[1]) / 2;
      const river = box(
        this.scene,
        water,
        roadX(m, mid),
        roadY(m, mid) - 4.4,
        mid,
        410,
        0.05,
        40,
      );
      river.castShadow = false;
      this.water = river;
      water.normalMap = surfaceTexture('road-normal') || null;
      if (water.normalMap) {
        water.normalMap.repeat.set(30, 4);
        textures.add(water.normalMap);
      }
      water.normalScale.set(0.16, 0.16);
    }
    if (m.river) this.buildRiver(m);
    if (m.bridge) {
      const bridge = new T.Group(),
        wood = material('#8a6e4c'),
        rail = material('#c9b48c');
      for (let z = m.bridge[0]; z <= m.bridge[1]; z += 1.4) {
        box(bridge, wood, roadX(m, z), roadY(m, z) + 0.11, z, 5, 0.18, 1.25);
        if (Math.round(z * 10) % 28 === 0)
          for (const side of [-1, 1])
            box(bridge, rail, roadX(m, z) + side * 2.4, roadY(m, z) + 0.8, z, 0.09, 1.6, 0.1);
      }
      for (const side of [-1, 1])
        for (let z = m.bridge[0] + 1.4; z < m.bridge[1] - 1.4; z += 2.8)
          box(bridge, rail, roadX(m, z) + side * 2.45, roadY(m, z) + 1.3, z, 0.09, 0.1, 2.85);
      this.scene.add(batch(bridge));
    }
  }
  /**
   * The chapter river: one ribbon in its carved channel, falling gently
   * downstream, passing under the bridge and bending away before the climb.
   * Where the banks give way to lower ground, the surface tucks beneath it.
   */
  private buildRiver(m: Mission) {
    const span = riverSpan(m)!;
    const half = m.river!.width / 2 + 1.6;
    const cols = 13;
    const positions: number[] = [],
      indices: number[] = [];
    let rows = 0;
    for (let z = span[0]; z <= span[1]; z += 2.5, rows++) {
      const centre = riverX(m, z)!;
      const sink = 3.2 * smooth(span[1] - 60, span[1], z);
      for (let i = 0; i < cols; i++) {
        // Extend the two outer strips down into the banks, including the
        // steep cut next to the bridge, so no water edge hangs in the air.
        const edge = Math.max(0, Math.abs(i - 6) - 4);
        const lateral = (i - 6) * (half / 4) + Math.sign(i - 6) * edge * 1.5;
        const x = centre + lateral;
        let y = riverLevel(m, z) - sink - edge * edge * 1.4;
        // Where the carved banks give way downstream, tuck the surface under the ground.
        const ground = heightAt(m, x, z);
        if (z > span[1] - 90 && ground < y - 0.25) y = ground - 0.6;
        const w = toWorld(m, x, z);
        positions.push(w.x, y, w.z);
      }
    }
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const a = j * cols + i;
        indices.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const water = flowingWater(this.windTime, '#367d83', 1);
    water.emissive.set('#103943');
    water.emissiveIntensity = .58;
    water.roughness = 0.05;
    water.envMapIntensity = 1.6;
    const river = mesh(geo, water, this.scene);
    river.castShadow = false;
    river.userData.routeWorld = true;
  }
  private addTerrainChunks(
    geometry: T.BufferGeometry,
    mat: T.Material,
    cols: number,
    rows: number,
    worldCoordinates = false,
  ) {
    const original = geometry.index!.array;
    for (let first = 0; first < rows; first += 160) {
      const last = Math.min(rows, first + 160),
        base = first * cols,
        g = new T.BufferGeometry();
      for (const [name, attr] of Object.entries(geometry.attributes)) {
        const a = attr as T.BufferAttribute;
        g.setAttribute(
          name,
          new T.BufferAttribute(
            a.array.slice(base * a.itemSize, (last + 1) * cols * a.itemSize),
            a.itemSize,
          ),
        );
      }
      const count = (last - first) * (cols - 1) * 6,
        offset = first * (cols - 1) * 6;
      g.setIndex(
        Array.from(
          original.slice(offset, offset + count),
          (x) => Number(x) - base,
        ),
      );
      g.computeBoundingSphere();
      const o = mesh(g, mat, this.scene);
      // Terrain self-shadowing is the costliest part of the sun's shadow pass.
      // The road deck lies on the ground and never needs to cast.
      o.castShadow = worldCoordinates && this.settings.quality !== 'auto' && TIERS.terrainShadows[this.tier];
      if (worldCoordinates) this.terrainMeshes.push(o);
      o.userData.routeWorld = worldCoordinates;
      const pos = g.attributes.position;
      // Terrain stations come from the route; world z is not monotonic on the switchback.
      const a = pos.getZ(0),
        b = pos.getZ(pos.count - 1);
      this.chunks.push({
        mesh: o,
        start: worldCoordinates ? first - 60 : Math.min(a, b),
        end: worldCoordinates ? last - 60 : Math.max(a, b),
        ahead: 900,
        behind: 320,
      });
    }
    geometry.dispose();
  }
  private buildNature(m: Mission) {
    const layout = sceneryLayout(m);
    const lush = LUSH[m.id] ?? 0.5;
    const obj = new T.Object3D();
    const tint = new T.Color();
    const rng = mulberry(m.seed * 7 + 3);
    const plantings: Planting[] = [];
    const plant = (kind: FloraKind, x: number, z: number, scale: number, yaw: number, t: number, lift = 0) => {
      const w = worldPose(m, x, z, yaw);
      plantings.push({ kind, x: w.x, y: w.y + lift, z: w.z, scale, yaw: w.yaw, tint: t });
    };
    for (const p of layout.plants) if (p.z < m.length + 77) plant(p.kind, p.x, p.z, p.scale, p.yaw, p.tint);
    // A shelter belt behind the clinic frames the roof against the valley.
    const grove = mulberry(m.seed + 401);
    for (let i = 0; i < 35; i++) {
      const x = (i % 2 ? 1 : -1) * (2 + grove() * 15.2), z = m.length + 28 + grove() * 9;
      plant(i % 6 === 0 ? 'palm' : i % 3 === 0 ? 'mango' : 'banana', x, z, 0.62 + grove() * 0.53, grove() * 6.28, grove());
    }
    // Forested hills: whole trees, drawn in their flat form out here.
    const hillCount = Math.round(TIERS.hills[this.tier] * (0.45 + lush * 0.55));
    for (let i = 0, placed = 0; i < hillCount * 2 && placed < hillCount; i++) {
      const z = rng() * (m.length + 134) - 57;
      const side = rng() > 0.5 ? 1 : -1;
      const x = roadX(m, z) + side * (48 + Math.pow(rng(), 0.8) * 268);
      const y = heightAt(m, x, z);
      if (y < this.waterLevel + 1.5) continue;
      if (z > m.length - 40 && Math.abs(x) < 60) continue;
      const r = rng();
      plant(r < 0.42 ? 'broadleaf' : r < 0.42 + 0.34 * lush ? 'canopy' : r < 0.86 ? 'mango' : 'oilpalm', x, z, 0.85 + rng() * 0.75, rng() * 6.28, rng(), -0.3);
      placed++;
    }
    // Undergrowth: bushes, ferns and tall grass between the verge and the trees.
    const small = Math.round(TIERS.undergrowth[this.tier] * (m.length / 1100));
    for (let i = 0; i < small; i++) {
      const z = rng() * (m.length + 90) - 40;
      const side = rng() > 0.5 ? 1 : -1;
      const x = roadX(m, z) + side * (roadWidth(m, z) + 1.9 + Math.pow(rng(), 1.7) * 34);
      if (this.keepClear(m, x, z, 1.7)) continue;
      const r = rng(), d = Math.abs(x - roadX(m, z)) - roadWidth(m, z);
      const kind = r < 0.34 + lush * 0.12 ? 'bush' : r < 0.5 + lush * 0.24 ? 'fern' : 'reed';
      // Keep sight lines through the verges: tall stands grow further back.
      plant(kind, x, z, (d < 4.5 ? 0.45 : 0.72) + rng() * (d < 4.5 ? 0.3 : 0.62), rng() * 6.28, rng());
    }
    const far = this.tier === 2;
    this.flora = new FloraField(this.renderer, plantings, {
      near: this.low ? 0 : far ? 40 : 27, mid: this.low ? 34 : far ? 96 : 66,
      undergrowth: this.low ? 48 : far ? 92 : 68, reach: 900, shadows: 1, keep: 1,
    });
    this.scene.add(this.flora.group);
    const wells = layout.wells, homes = layout.homes;
    this.grass = new GrassField(this.ground, (z, offset, y, r) => {
      const x = roadX(m, z) + offset;
      const edge = roadDistance(m, x, z) - roadWidth(m, z);
      if (edge < 0.15 || y < this.waterLevel + 0.4 || onBridge(m, z) || z < -52 || (z > m.length - 20 && Math.abs(x) < 25)) return 0;
      if (ridgeAt(m, z) > 0.1 && offset < 0) return 0;
      for (const h of homes) if (Math.abs(h.z - z) < 7 && Math.hypot(h.x - x, h.z - z) < Math.max(h.width, h.depth) * 0.5 + 1.1) return 0;
      for (const w of wells) if (Math.hypot(w.x - x, w.z - z) < 2.6) return 0;
      if (this.keepClear(m, x, z, -1)) return 0;
      // Trodden short beside the road, knee high further out.
      return (0.2 + 0.34 * smooth(0.2, 5, edge)) * (0.75 + r * 0.6) * (1 + (1 - lush) * 0.25);
    }, { density: TIERS.grass[this.tier], reach: this.low ? 42 : far ? 88 : 64, near: this.low ? 0 : far ? 30 : 18 }, 1 - lush, m.seed);
    this.scene.add(this.grass.group);
    // Granite kopjes and termite mounds.
    const rockGeo = boulderGeometry();
    const rockMat = stoneMaterial();
    rockMat.roughness = 0.82;
    rockMat.map = surfaceTexture('ground-color') || null;
    if (rockMat.map) {
      rockMat.map.repeat.set(0.35, 0.35);
      textures.add(rockMat.map);
    }
    const rocks = new T.InstancedMesh(rockGeo, rockMat, Math.max(1, layout.boulders.length));
    layout.boulders.forEach((b, i) => {
      const w = worldPose(m, b.x, b.z, b.yaw);
      obj.position.set(w.x, w.y - b.sy * 0.25, w.z);
      obj.rotation.set(0, w.yaw, 0);
      obj.scale.set(b.sx, b.sy, b.sz);
      obj.updateMatrix();
      rocks.setMatrixAt(i, obj.matrix);
      rocks.setColorAt(i, tint.setHSL(0.07, 0.12, 0.55 + (i % 5) * 0.04).multiplyScalar(1.9));
    });
    rocks.count = layout.boulders.length;
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    rocks.computeBoundingSphere();
    this.scene.add(rocks);
    if (layout.mounds.length) {
      const moundMat = stoneMaterial();
      const mounds = new T.InstancedMesh(moundGeometry(), moundMat, layout.mounds.length);
      layout.mounds.forEach((d, i) => {
        const w = worldPose(m, d.x, d.z, d.yaw);
        obj.position.set(w.x, w.y, w.z);
        obj.rotation.set(0, w.yaw, 0);
        obj.scale.setScalar(d.scale);
        obj.updateMatrix();
        mounds.setMatrixAt(i, obj.matrix);
      });
      mounds.castShadow = true;
      mounds.receiveShadow = true;
      mounds.computeBoundingSphere();
      this.scene.add(mounds);
    }
    // Pebbles scattered on the road surface.
    const pebbleGeo = new T.IcosahedronGeometry(1, 0);
    geometries.add(pebbleGeo);
    const pebbleMat = material('#8a5a40', 0.9);
    const pebbles = new T.InstancedMesh(pebbleGeo, pebbleMat, TIERS.pebbles[this.tier]);
    for (let i = 0; i < pebbles.count; i++) {
      const z = rng() * m.length,
        x = roadX(m, z) + (rng() - 0.5) * 8.8;
      const w = worldPose(m, x, z);
      obj.position.set(w.x, heightAt(m, x, z) + 0.075, w.z);
      obj.rotation.set(rng(), rng() * 6, rng());
      obj.scale.set(0.025 + rng() * 0.055, 0.018 + rng() * 0.035, 0.035 + rng() * 0.045);
      obj.updateMatrix();
      pebbles.setMatrixAt(i, obj.matrix);
    }
    pebbles.receiveShadow = true;
    pebbles.computeBoundingSphere();
    this.scene.add(pebbles);
  }
  /** Set pieces, water and the clinic yard stay free of undergrowth. */
  private keepClear(m: Mission, x: number, z: number, margin: number) {
    if (margin >= 0 && roadDistance(m, x, z) < roadWidth(m, z) + margin) return true;
    if (z > m.length - 22 && Math.abs(x) < 26) return true;
    if (margin >= 0 && ridgeAt(m, z) > 0.1 && x < roadX(m, z)) return true;
    if (margin >= 0 && onBridge(m, z)) return true;
    const river = riverX(m, z);
    if (river !== null && Math.abs(x - river) < m.river!.width / 2 + 1.5) return true;
    for (const s of roadSections(m)) {
      if (s.kind !== 'market' && s.kind !== 'landslide' && s.kind !== 'planks') continue;
      if (Math.abs(z - s.z) < s.length / 2 + 4 && Math.abs(x - roadX(m, z)) < 14) return true;
    }
    return false;
  }
  private buildLandscape(m: Mission, look: ReturnType<typeof chapterLook>) {
    const bounds = routeBounds(m);
    this.scene.add(ridgelines(m, bounds));
    this.scene.add(valleyWater(this.waterLevel, bounds));
    this.scene.add(mistDecks(this.waterLevel, bounds, look.mist));
    this.birds = new Birds(TIERS.birds[this.tier]);
    this.scene.add(this.birds.mesh);
    this.fireflies = new Fireflies(TIERS.fireflies[this.tier]);
    this.scene.add(this.fireflies.points);
    const fires = villageSites(m).map((z, i) => {
      const x = roadX(m, z) + (i % 2 ? -1 : 1) * 19;
      const w = worldPose(m, x, z + 8);
      return new T.Vector3(w.x, w.y, w.z);
    });
    this.smoke = new Smoke(fires, TIERS.smoke[this.tier]);
    this.scene.add(this.smoke.points);
    const ember = material('#ff9a4a', 0.6);
    ember.emissive.set('#ff7a2a');
    ember.emissiveIntensity = 3;
    const pit = material('#3b3029');
    for (const f of fires) {
      mesh(new T.CylinderGeometry(0.7, 0.8, 0.18, 10), pit, this.scene, f.x, f.y + 0.05, f.z);
      mesh(new T.IcosahedronGeometry(0.28, 0), ember, this.scene, f.x, f.y + 0.2, f.z);
    }
  }
  private buildRoute(m: Mission) {
    // Posts and signs are individually knockable; see `animateKnocks`.
    const layout = sceneryLayout(m);
    this.posts = layout.posts;
    const postGeo = new T.CylinderGeometry(0.045, 0.05, 0.9, 5);
    postGeo.translate(0, 0.45, 0);
    const reflectorGeo = new T.BoxGeometry(0.12, 0.18, 0.055);
    reflectorGeo.translate(0, 0.8, 0);
    geometries.add(postGeo);
    geometries.add(reflectorGeo);
    const postMat = material('#e6e1cc'),
      reflector = material('#f4da7d');
    reflector.emissive.set('#e0a640');
    reflector.emissiveIntensity = 0.6;
    const postList = this.posts.filter((p) => p.kind !== 'sign');
    const posts = new T.InstancedMesh(postGeo, postMat, postList.length);
    const lamps = new T.InstancedMesh(reflectorGeo, reflector, postList.length);
    const obj = new T.Object3D();
    let k = 0;
    this.posts.forEach((post, index) => {
      const w = worldPose(m, post.x, post.z, Math.PI);
      if (post.kind === 'sign') {
        const g = new T.Group();
        g.position.set(w.x, w.y, w.z);
        g.rotation.y = w.yaw;
        box(g, material('#3a3a30'), 0, 1, -0.085, 0.09, 2, 0.09); // behind the board, as drivers see it
        box(g, label(post.text!, '#f3ead2', '#2b4a3e'), 0, 1.9, 0, 4, 0.85, 0.08);
        g.userData.routeWorld = true;
        g.userData.postIndex = index;
        this.signGroups.set(index, g);
        this.scene.add(g);
        return;
      }
      const ridge = post.kind === 'ridge';
      obj.position.set(w.x, w.y, w.z);
      obj.rotation.set(0, w.yaw, 0);
      obj.scale.set(ridge ? 1.2 : 1, ridge ? 1.22 : 1, ridge ? 1.4 : 1);
      obj.updateMatrix();
      posts.setMatrixAt(k, obj.matrix);
      lamps.setMatrixAt(k, obj.matrix);
      this.postRest[index] = obj.matrix.clone();
      post.instance = k++;
      const pivot = nearestPivot(m, post.z) ?? 365;
      if (ridge && Math.round(post.z - (pivot - 63)) % 15 === 0) {
        const heading = Math.sin(
          Math.atan2(roadX(m, post.z + 8) - roadX(m, post.z), 8),
        );
        const g = new T.Group();
        g.position.set(w.x, w.y, w.z);
        g.rotation.y = w.yaw;
        box(g, label(heading > 0 ? '› ›' : '‹ ‹', '#ffdc82', '#263536', 256, 128), 0, 1.4, 0, 1.6, 0.65, 0.08);
        g.userData.routeWorld = true;
        this.signGroups.set(index, g);
        this.scene.add(g);
      }
    });
    for (const inst of [posts, lamps]) {
      inst.userData.routeWorld = true;
      inst.castShadow = true;
      inst.computeBoundingSphere();
      this.scene.add(inst);
      this.postMeshes.push(inst);
    }
  }
  private rumble(strength: number) {
    if (this.settings.reducedMotion || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    for (const pad of navigator.getGamepads()) {
      const actuator = (pad as any)?.vibrationActuator;
      actuator?.playEffect?.('dual-rumble', {
        duration: 90 + strength * 160,
        strongMagnitude: clamp(strength, 0.1, 1),
        weakMagnitude: clamp(strength * 0.6 + 0.2, 0.2, 1),
      })?.catch?.(() => {});
    }
  }
  /** Knocked posts and signs tumble away from the truck and come to rest. */
  private animateKnocks(dt: number) {
    const e = this.engine;
    while (this.seenKnocks < e.knocked.length) {
      const k = e.knocked[this.seenKnocks++];
      this.knocks.push({ index: k.index, t: 0, vx: k.vx, vz: k.vz, spin: (k.index % 2 ? 1 : -1) * (4 + (k.index % 5)) });
    }
    if (!this.knocks.length) return;
    const m = new T.Matrix4(),
      q = new T.Quaternion(),
      p = new T.Vector3(),
      s = new T.Vector3();
    let touched = false;
    for (const k of this.knocks) {
      if (k.t > 2.2) continue;
      k.t += dt;
      const t = Math.min(k.t, 1.1);
      const speed = Math.hypot(k.vx, k.vz) || 1;
      const push = Math.min(1.6, 0.35 + speed * 0.06);
      const dx = k.vx * push * t * 0.6,
        dz = k.vz * push * t * 0.6;
      const lift = Math.max(0, 2.2 * t - 4.9 * t * t) + 0;
      const fall = Math.min(Math.PI / 2, k.t * 3.2);
      const axis = new T.Vector3(k.vz, 0, -k.vx).normalize();
      const post = this.posts[k.index];
      const rest = this.postRest[k.index];
      if (rest && post.instance !== undefined) {
        rest.decompose(p, q, s);
        const turn = new T.Quaternion().setFromAxisAngle(axis, fall).multiply(q);
        const spin = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), k.spin * t * 0.3);
        m.compose(p.clone().add(new T.Vector3(dx, lift, dz)), spin.multiply(turn), s);
        for (const inst of this.postMeshes) inst.setMatrixAt(post.instance, m);
        touched = true;
      }
      const g = this.signGroups.get(k.index);
      if (g) {
        if (!g.userData.rest) g.userData.rest = { p: g.position.clone(), q: g.quaternion.clone() };
        const r = g.userData.rest as { p: T.Vector3; q: T.Quaternion };
        g.position.copy(r.p).add(new T.Vector3(dx, lift, dz));
        g.quaternion.setFromAxisAngle(axis, fall).multiply(r.q);
      }
    }
    if (touched) for (const inst of this.postMeshes) inst.instanceMatrix.needsUpdate = true;
  }
  render(dt: number, frameDelta = dt) {
    if (this.disposed) return;
    // Apply buffer changes BEFORE drawing, never after presenting a valid frame.
    // In particular setPixelRatio() implicitly clears the screen through setSize().
    const graphics = this.pendingGraphics;
    this.pendingGraphics = null;
    if (graphics === 'tier') {
      this.tier = this.governor.tier;
      this.applyTier();
    } else if (graphics === 'scale') this.applyResolution();
    const e = this.engine,
      m = e.mission;
    const preview = this.openingTime !== null && !this.settings.reducedMotion;
    const careShot = preview && this.openingTime! < OPENING_BEATS.road;
    const vista = preview && !careShot && this.openingTime! < OPENING_BEATS.kit;
    const viewProgress = careShot ? m.length : vista ? vistaStation(m) : e.progress;
    this.clock += dt;
    const alpha = e.phase === 'driving' ? e.interpolation : 1;
    this.renderedPosition
      .set(e.previousPosition.x, e.previousPosition.y, e.previousPosition.z)
      .lerp(this.currentPose.set(e.position.x, e.position.y, e.position.z), alpha);
    this.renderedRotation
      .set(
        e.previousRotation.x,
        e.previousRotation.y,
        e.previousRotation.z,
        e.previousRotation.w,
      )
      .slerp(
        this.currentOrientation.set(
          e.rotation.x,
          e.rotation.y,
          e.rotation.z,
          e.rotation.w,
        ),
        alpha,
      );
    const p = this.renderedPosition;
    this.truck.root.position.copy(p);
    this.truck.root.quaternion.copy(this.renderedRotation);
    this.windTime.value = this.clock;
    atmosphereUniforms.uTime.value = this.clock;
    this.living.update(e, this.clock, viewProgress);
    this.trafficArt.update(e, alpha, this.settings.reducedMotion);
    const phase = e.phase === 'paused' ? e.previous : e.phase;
    const arriving = phase === 'restoring' || phase === 'results';
    const arrivalTime = arriving ? (e.phase === 'results' ? ARRIVAL.end : e.restoreTime) : 0;
    this.care.root.visible = careShot || arriving || e.progress > m.length - 100;
    if (!this.care.root.visible) this.careLight = 0;
    this.setClinicLamps(!m.race && (careShot || arriving || e.progress > m.length - 130));
    if (this.care.root.visible) {
      const opening = this.openingTime ?? 0;
      this.careLight = this.care.update(careShot ? opening : this.clock, !!this.settings.reducedMotion, {
        // The reserve lamp dims through the opening; the battery then takes over.
        reserve: careShot ? 1 - 0.4 * smooth(OPENING_BEATS.care, OPENING_BEATS.road, opening) : 0.7,
        power: smooth(ARRIVAL.lightsOn, ARRIVAL.lightsOn + .8, arrivalTime),
        since: arrivalTime - ARRIVAL.lightsOn,
        devices: smooth(ARRIVAL.devices, ARRIVAL.devices + 0.8, arrivalTime),
      });
    }
    for (const chunk of this.chunks) {
      const distance = Math.max(chunk.start - viewProgress, viewProgress - chunk.end);
      chunk.mesh.visible = chunk.end > viewProgress - chunk.behind && chunk.start < viewProgress + chunk.ahead;
    }
    if (this.water) {
      const mat = this.water.material as T.MeshStandardMaterial;
      if (mat.normalMap) {
        mat.normalMap.offset.x = this.clock * 0.019;
        mat.normalMap.offset.y = this.clock * 0.008;
      }
    }
    // Light: golden hour sliding into dusk as the clinic gets closer.
    // The care room is seen at dusk, like the arrival it foreshadows.
    const sky = this.applySky(careShot ? m.length * 0.9 : viewProgress);
    const brightness = this.settings.brightness ?? 1;
    this.renderer.toneMappingExposure = sky.exposure * brightness;
    const enhanced = this.settings.enhancedVisibility ? 1.6 : 1;
    this.moonFill.intensity = sky.hemiIntensity * (1 + (enhanced - 1) * sky.darkness);
    if (arriving && arrivalTime < ARRIVAL.firstLight) {
      this.moonFill.color.set('#c2daff');
      this.moonFill.groundColor.set('#b38367');
      this.moonFill.intensity = 1.1;
    }
    const rain = rainAt(m, viewProgress);
    (this.scene.fog as T.FogExp2).density = 0.00072 * (1 + sky.darkness * 0.9) * (1 + rain * 0.7) * (m.id === 3 ? 1.5 : 1);
    atmosphereUniforms.uMist.value = chapterLook(m).mist * (0.45 + 0.55 * sky.darkness);
    // Clear air around the truck by day; rain and night pull the haze closer.
    atmosphereUniforms.uFogClear.value = 45 * (1 - sky.darkness * 0.6) * (1 - rain * 0.45);
    atmosphereUniforms.uFogBase.value = (careShot ? roadY(m, m.length) : p.y) - 16;
    const lightning =
      m.id === 4 && !arriving && !careShot &&
      !this.settings.reducedFlashes &&
      !this.settings.reducedMotion
        ? Math.pow(Math.max(0, Math.sin(this.clock * 0.27)), 90) * sky.darkness
        : 0;
    atmosphereUniforms.uFlash.value = lightning;
    this.sun.intensity = sky.lightIntensity + lightning * 1.5;
    const night = nightProfile(m);
    const lampScale = 0.22 + 0.78 * sky.darkness;
    this.trafficArt.lightScale = lampScale;
    this.headlights.forEach((light, i) => {
      light.shadow.autoUpdate = sky.darkness > 0.15;
      const high = beamMode(m, Math.abs(e.speed)) === 'HIGH BEAMS';
      light.angle = high ? 0.4 : 0.52;
      light.distance = night.beam;
      // Once the truck is parked for the handover, only parking lamps stay on.
      const parked = arriving ? 0.18 : 1;
      light.intensity = (high ? 360 : 290) * lampScale * parked;
      light.target.position.set(
        e.steering * 8,
        -0.5,
        55,
      );
    });
    this.sky.rotation.y = 0;
    this.animateKnocks(dt);
    this.birds.update(this.clock, p, sky.sunDir, sky.darkness < 0.75);
    this.fireflies.update(
      this.clock,
      p,
      (x, z) => worldHeight(m, x, z),
      smooth(0.45, 0.9, sky.darkness) * (rain > 0.5 ? 0.3 : 1),
    );
    this.smoke.update(dt, this.clock);
    // Contact feedback: every real knock shakes the operator, not only damage.
    if (e.impacts > this.seenImpacts) {
      this.seenImpacts = e.impacts;
      this.rig.addTrauma(0.55);
      this.rumble(1);
      this.burst = 1;
    }
    if (e.contactSerial > this.seenContacts) {
      this.seenContacts = e.contactSerial;
      this.rig.addTrauma(clamp(e.contactStrength, 0.08, 0.5));
      this.rumble(e.contactStrength);
      this.burst = Math.max(this.burst, e.contactStrength);
    }
    for (let i = 0; i < 4; i++) {
      const wheel = this.truck.wheels[i];
      wheel.position.y = -(e.vehicle.wheelSuspensionLength(i) ?? 0.45);
      wheel.rotation.y = i < 2 ? e.steering : 0;
      this.truck.tires[i].rotation.x = e.wheelSpin;
    }
    this.truck.tail.emissiveIntensity = !arriving && e.braking > 0.1 ? 3.2 : 0.3;
    for (const wiper of this.truck.wipers)
      wiper.rotation.z =
        rain > 0.2 ? Math.sin(this.clock * 4.5) * 0.72 : 0.65;
    this.truck.cargo.rotation.set(0,0,Math.sin(this.clock * 21)*e.roadPulse*.012);
    this.truck.cargo.position.copy(this.cargoRest);
    this.truck.cargo.position.y += e.roadPulse * Math.sin(this.clock * 25) * .008;
    this.truck.rack.rotation.x = -.81;
    const restoring = arriving;
    const A = ARRIVAL;
    const t = arrivalTime;
    const still = !!this.settings.reducedMotion;
    const W = this.clinic.width;
    const fwd = this.scratchForward.set(Math.sin(e.heading), 0, Math.cos(e.heading));
    this.truck.tailgate.rotation.x = (-smooth(A.tailgateOpen, A.tailgateOpen + 1.4, t) * Math.PI) / 2;
    this.truck.cargo.visible = t < A.setDown;
    // The kit leaves the tailgate, clears the side of the truck and reaches the power cabinet.
    const nearClinic = restoring || p.z > m.length - 180;
    if (nearClinic || careShot || !this.clinicInitialized) {
      this.garden.root.visible = nearClinic || careShot;
      this.clinicInitialized = true;
      const tailLocal = this.clinic.root.worldToLocal(this.tailLocal.copy(p).addScaledVector(fwd, -1.58));
      const cabinetLocal = this.cabinetLocal.set(W * 0.48, 0, 5.74);
      // The cuts omit the middle of a 20 metre walk. Keep each visible
      // stride close to walking pace, independent of the parking position.
      const lift = smooth(A.tailgateOpen+.4, A.crossCourt-.08, t);
      const carry = smooth(A.crossCourt - .45, A.setDown, t);
      const lower = smooth(A.setDown - .65, A.setDown, t);
      const kitLocal = this.kitLocal;
      if (t < A.crossCourt) {
        kitLocal.copy(tailLocal).setY(0);
        const slide = smooth(A.tailgateOpen+.4,A.crossCourt-.32,t);
        kitLocal.x += fwd.x*2.14*slide;
        kitLocal.z += fwd.z*2.14*slide;
      } else {
        kitLocal.copy(cabinetLocal);
        kitLocal.x -= (1-carry)*1.15;
        kitLocal.z += (1-carry)*4.55;
      }
      const kitWorld = this.clinic.root.localToWorld(this.kitWorld.copy(kitLocal));
      const tangentWorld = this.kitTangentWorld.set(0,0,1);
      const perp = this.kitPerp.set(1,0,0);
      const carrying = t > A.tailgateOpen+.4 && t < A.setDown;
      if (t < A.crossCourt) {
        tangentWorld.copy(fwd);
        perp.set(fwd.z,0,-fwd.x);
      }
      if (carrying) {
        const {cargo,rack,root} = this.truck;
        const bob = still ? 0 : .02*Math.sin(t*12)*Math.sin(carry*Math.PI);
        const ground = heightAt(m, kitWorld.x, kitWorld.z);
        const y = T.MathUtils.lerp(p.y+this.cargoRest.y,ground+1.04,
          smooth(A.lift-.03,A.crossCourt,t)) + bob - .21*lower;
        root.worldToLocal(cargo.position.copy(kitWorld).setY(y));
        // Match the truck until the cut, then level the load for walking.
        if (t >= A.crossCourt) cargo.quaternion.copy(this.renderedRotation).invert();
        rack.rotation.x = -.81*(1-lift);
      }
      this.clinic.battery.visible = t >= A.setDown;
      // Inverter lamp: red on reserve, amber while connecting, green once the battery carries the load.
      this.clinic.switchCap.position.z = 2.345 - .032 * smooth(A.connected - .25, A.connected, t);
      const status = this.clinic.status;
      if (t < A.connect + 0.9) status.emissive.set('#ff4d32');
      else if (t < A.connected) status.emissive.set('#ffb23a');
      else status.emissive.set('#58f29a');
      this.clinic.display.emissiveIntensity = smooth(A.connected - 0.2, A.connected + 0.6, t) * 0.55;
      status.emissiveIntensity = .9 + 1.1 * smooth(A.connect,A.connected,t);
      this.installation.update(t, dt, still);
      // Inside first, then the rest of the compound.
      const mains = smooth(A.lightsOn, A.lightsOn + 1.1, t);
      const devices = smooth(A.devices, A.devices + 0.8, t);
      const compound = (i: number) => smooth(A.compound + i * 0.45, A.compound + 0.9 + i * 0.45, t);
      this.clinic.panes.forEach((pane, i) => {
        const a = compound(i),
          mat = pane.material as T.MeshStandardMaterial;
        mat.color.set(a > 0 ? '#899c82' : '#102223');
        // Before the power returns, only the doorway glows, from the reserve lamp inside.
        mat.emissiveIntensity = i === 1 && a === 0 && t < A.lightsOn ? 0.09 : a * 0.025;
        mat.opacity = 0.13;
      });
      this.clinic.interiorLights.forEach(
        (light, i) => (light.intensity = i === 2 ? this.careLight * 6 : compound(i) * 17),
      );
      this.clinicWingGlow.forEach((mat, i) => {
        mat.emissiveIntensity = smooth(A.compound + 1.2 + i * 0.35, A.compound + 2.4 + i * 0.35, t) * 0.7;
      });
      this.clinic.interiorMats.forEach((mat, i) => {
        mat.color
          .copy(this.clinic.interiorColors[i])
          .multiplyScalar(0.13 + mains * 0.87);
        mat.emissive
          .copy(this.clinic.interiorColors[i])
          .multiplyScalar(mains * 0.08);
      });
      this.clinic.screen.emissiveIntensity = devices * 0.8;
      this.clinic.fan.rotation.y =
        t > A.lightsOn ? (t - A.lightsOn) * Math.min(12, (t - A.lightsOn) * 3) : 0;
      // Let the power-on glow settle so the team and facade remain readable.
      const settledLight = T.MathUtils.lerp(1, 0.7, smooth(A.end - 4, A.end, t));
      // One porch bulb stays on the reserve until the solar power arrives.
      const porch = 0.07 + 0.93 * smooth(A.compound + 0.6, A.compound + 1.8, t);
      this.clinic.lights[0].intensity = porch * 27 * settledLight;
      // Reuse one porch light as a portable warm work lamp at the cut.
      // No light-count changes or material compilation during the sequence.
      const work = this.clinic.lights[1];
      work.position.set(3,3.5,3);
      work.intensity = smooth(A.compound + 1.2, A.compound + 2.4, t) * 19 * settledLight;
      if (restoring && t < A.firstLight) {
        if (t < A.connect) {
          work.position.copy(kitLocal).add(this.localAim.set(-1.7,3.5,2.2));
          work.intensity = 28 * smooth(0,2,t);
        } else if (t < A.panels) {
          work.position.set(W*.48+.9,2.65,3.55);
          work.intensity = 8;
        } else {
          work.position.set(-.9,9.9,3.7);
          work.intensity = 41;
        }
      }
      this.garden.illuminate(smooth(A.compound+.85,A.compound+2.4,t));
      this.garden.ground(7, kitWorld, .073, carrying);
      this.garden.ground(8, p, .069, restoring);
      this.clinic.fixture.emissiveIntensity = porch * 1.6 * settledLight;
      this.clinic.glowMat.opacity = (porch - 0.07) * 0.045;
      const lookAtTruck = this.lookTarget;
      for (let i = 0; i < this.people.length; i++) {
        const person = this.people[i],
          receiver = i < 2;
        const baseX = [-3.2,3.2,-2.2,4.85,3.78,-2.84,5.64][i],
          baseZ = m.length + [10,10,12.9,13.6,12.9,13.25,12.65][i];
        const side = i ? 1 : -1;
        let walking = 0, mode: 'idle' | 'walk' | 'wave' | 'connect' | 'carry' = 'idle';
        let yaw = 0;
        const pos = person.group.position;
        if (receiver && restoring) {
          if (t < A.lift) {
            // Out to the tailgate, then wait while it opens.
            const grip = this.gripWorld.copy(kitWorld).addScaledVector(perp,side*1.16);
            const reach = smooth(0.5, A.unload, t);
            pos.set(T.MathUtils.lerp(baseX, grip.x, reach), 0, T.MathUtils.lerp(m.length + 3, grip.z, reach));
            const facing = Math.atan2(grip.x - baseX, grip.z - (m.length + 3));
            const turn = -side*Math.PI/2-facing;
            yaw = facing + Math.atan2(Math.sin(turn),Math.cos(turn))*smooth(A.unload-.55,A.lift,t);
            if (t > 0.5 && t < A.unload - 0.2) { walking = 0.28; mode = 'walk'; }
          } else if (t < A.setDown) {
            pos.set(kitWorld.x, 0, kitWorld.z).addScaledVector(perp, side * 1.16);
            yaw = -side * (Math.PI/2 - (t >= A.crossCourt ? .69 : 0));
            walking = carry > 0.02 && carry < 0.98 ? 0.28 : 0;
            mode = t >= A.crossCourt && lower < .5 ? 'carry' : 'idle';
          } else {
            // One connects the battery; the other steps back to watch.
            const spot = this.gripLocal.set(i ? W * 0.48 + 1.3 : W * 0.48 - .28, 0, i ? 5.3 : 2.79);
            this.clinic.root.localToWorld(spot);
            pos.set(spot.x, 0, spot.z);
            yaw = i ? .36 : -.59;
            if (!i && t < A.connected + 0.5) mode = 'connect';
            if (!i && t >= A.panels) {
              // After the cut the technician has stepped clear of the cabinet.
              pos.set(-W*.29,0,m.length+15.28);
              yaw = 2.68;
            }
          }
        } else {
          pos.set(baseX, 0, baseZ);
          if (receiver && !restoring)
            pos.z = T.MathUtils.lerp(baseZ, m.length + 3, smooth(m.length - 50, m.length - 8, e.progress));
          // Towards the truck as it arrives; towards the clinic once the lights return.
          yaw = restoring && t >= A.lightsOn
            ? Math.atan2(-pos.x, m.length + 19 - pos.z)
            : Math.atan2(p.x - pos.x, p.z - pos.z);
          if (!restoring && receiver && e.progress > m.length - 50 && e.progress < m.length - 8) {
            walking = 0.15;
            mode = 'walk';
          }
          // A welcome as the truck stops, and again as the lights come on.
          if (restoring && (i === 3 || i === 4 || i === 6)) {
            const welcome = .4 + (i - 3) * .52;
            const cheer = A.pullBack - .3 + (i - 3) * .71;
            if ((t > welcome && t < welcome + 1.9) || (t > cheer && t < cheer + 2.6)) mode = 'wave';
          }
        }
        person.group.rotation.set(0, yaw, 0);
        const gait = Math.sin(this.clock * 7 + i);
        for (let a = 0; a < 2; a++) {
          person.limbs[a].rotation.x = mode === 'carry' ? -0.85 : Math.sin(this.clock * 7 + a * Math.PI) * walking;
          person.limbs[a].rotation.z = mode === 'wave' && a === 0 ? 1.7 + Math.sin(this.clock * 4) * 0.2 : a ? -0.09 : 0.09;
          person.forearms[a].rotation.x = mode === 'carry' ? -0.95 : -0.15;
        }
        person.limbs[2].rotation.x = gait * walking;
        person.limbs[3].rotation.x = -gait * walking;
        person.calves[0].rotation.x = Math.max(0, -gait) * walking * 1.6;
        person.calves[1].rotation.x = Math.max(0, gait) * walking * 1.6;
        person.head.rotation.y = Math.sin(this.clock * 0.6 + i) * 0.07;
        const onSlab = receiver && restoring && t >= A.setDown && !i;
        pos.y = heightAt(m, pos.x, pos.z) + (onSlab ? .36 : 0) + Math.abs(gait) * walking * 0.025;
        this.garden.ground(i,pos,onSlab ? .37 : .071,nearClinic);
        const actor = this.staff[i];
        person.group.visible = !actor && p.z > m.length - 180;
        if (actor) {
          actor.group.position.copy(pos);
          actor.group.rotation.copy(person.group.rotation);
          actor.group.visible = p.z > m.length - 180;
          actor.animate(mode, dt);
          actor.smile(restoring ? .8 * smooth(A.lightsOn + .16 * i, A.compound + .2 * i, t) : 0);
          if (receiver && restoring && t >= A.lift - .32 && t < A.setDown) {
            actor.lean(.09 + .38*lower);
            if (lower>0) actor.sit(.32*lower,.16);
            const edge = this.gripWorld.set(side*.785,.055,-.3*(1-lift));
            this.truck.rack.localToWorld(edge);
            actor.look(edge,.55);
            actor.hold(this.localEye.copy(edge).addScaledVector(tangentWorld,side*.18),
              this.localAim.copy(edge).addScaledVector(tangentWorld,-side*.18));
          } else if (onSlab && t < A.panels) {
            const x = W*.48;
            const press = smooth(A.connect+.32,A.connected-.25,t)*(1-smooth(A.connected,A.panels,t));
            const panel = this.clinic.root.localToWorld(this.localAim.set(x,1.4,2.36));
            actor.lean(.18+.12*press);
            actor.look(panel,.57);
            actor.hold(this.clinic.root.localToWorld(this.localEye.set(x-.35,1.45,2.33)),
              this.clinic.root.localToWorld(this.localAim2.set(x-.085,1.33-.154*press,2.525-.118*press)));
          } else if (restoring && t > A.lightsOn && t < A.end) {
            // Everyone turns to the windows as the clinic lights up.
            actor.look(this.clinic.root.localToWorld(lookAtTruck.set(0, 2.4, 1.4)), 0.6 * smooth(A.lightsOn, A.lightsOn + 1, t));
          } else if (restoring && t < A.lift) actor.look(lookAtTruck.set(p.x, p.y + 1.2, p.z), 0.5);
        }
      }
    } else if (this.garden.root.visible || this.people[0].group.visible || this.staff[0]?.group.visible) {
      this.garden.root.visible=false;
      for (const person of this.people) person.group.visible = false;
      for (const actor of this.staff) if (actor) actor.group.visible = false;
    }
    // Sample orientation and position at the same instant, particularly
    // on high refresh displays between two fixed physics updates.
    const forward = this.forward.set(0,0,1).applyQuaternion(this.renderedRotation).setY(0).normalize();
    const heading = Math.atan2(forward.x,forward.z);
    const speed = clamp(Math.abs(e.speed) / 22.2, 0, 1);
    const goalFov =
      (this.camera.aspect < 1 ? 65 : 56) +
      (this.settings.reducedMotion || restoring ? 0 : speed * 9);
    this.speedFov += (goalFov - this.speedFov) * (1 - Math.exp(-dt * 3));
    if (!this.director && Math.abs(this.camera.fov - this.speedFov) > 0.03) {
      this.camera.fov = this.speedFov;
      this.camera.updateProjectionMatrix();
    }
    const portrait = this.camera.aspect < 1;
    // Center the completed clinic above the compact bottom action panel.
    // The handover remains in the same scene and the player's truck stays visible.
    const closingFrame = restoring ? this.settings.reducedMotion ? (t >= ARRIVAL.pullBack ? 1 : 0) : smooth(ARRIVAL.end - 5, ARRIVAL.end, t) : 0;
    const offset = preview ? (portrait ? 0 : -0.22) : 0;
    // On short phones the scene sits below the title, before the scrollable dock.
    const viewportHeight = portrait && restoring ? Math.max(1, this.renderer.domElement.clientHeight) : 1;
    // The intro text now carries the real-world fact, so the clinic sits a little lower.
    const portraitOffset = clamp(.5 - (265 + Math.max(150, viewportHeight * .23) / 2) / viewportHeight, -.06, .17);
    const offsetY = preview ? (portrait ? .26 : vista ? .12 : .17) : closingFrame * (portrait ? portraitOffset : .10);
    if (Math.abs(offset - this.storyCameraOffset) > .0005 || Math.abs(offsetY - this.storyCameraOffsetY) > .0005) {
      this.storyCameraOffset = offset;
      this.storyCameraOffsetY = offsetY;
      if (offset === 0 && offsetY === 0) this.camera.clearViewOffset();
      else this.camera.setViewOffset(1000 * this.camera.aspect, 1000, offset * 1000 * this.camera.aspect, offsetY * 1000, 1000 * this.camera.aspect, 1000);
    }
    if (preview) {
      const seconds = this.openingTime!;
      const shot = careShot ? 'care' : vista ? 'road' : 'kit';
      if (careShot) {
        // From the courtyard, through the door, into the care room.
        // A dusk crane down to the porch, through the door, then a slow landing at the bedside.
        const u = craneEase(smooth(OPENING_BEATS.care, OPENING_BEATS.road - 0.2, seconds));
        const local = this.careCurve.getPointAt(u, this.localEye);
        const aim = this.localAim.set(0, portrait ? 1.7 : 2.5, -0.6)
          .lerp(this.localAim2.copy(CARE_ROOM.door), smooth(0.55, 0.9, u))
          .lerp(this.localAim2.set(0.45, 1.28, -3.0), smooth(0.93, 0.995, u));
        this.clinic.root.localToWorld(this.eye.copy(local));
        this.clinic.root.localToWorld(this.aim.copy(aim));
      } else if (vista) {
        frameVista(m, seconds, this.eye, this.aim);
      } else {
        frameTruck(m.id, seconds, portrait, p, forward, this.eye, this.aim);
        this.eye.y = Math.max(this.eye.y, worldHeight(m, this.eye.x, this.eye.z) + 1.6);
      }
      // Separate locations use a clean cut, never a flight through the landscape.
      this.rig.place(this.eye, this.aim, dt, this.camera, careShot || shot !== this.openingShot);
      this.openingShot = shot;
    } else if (restoring) {
      const shot = still ? stillShot(t) : arrivalShot(t);
      this.arrivalCamera(shot, t, p, forward, portrait, still);
      this.rig.place(this.eye, this.aim, dt, this.camera, true);
    } else if (this.director) {
      this.director(this.camera, dt, p, heading);
    } else {
      const lead = 10 + speed * 11;
      const turn = routePoint(
        m,
        stationAhead(m, e.progress, lead, e.isAlt),
        e.isAlt,
      );
      this.aim.set(
        T.MathUtils.lerp(p.x + forward.x * lead, turn.x, 0.28),
        p.y + 0.7 + clamp(turn.y - p.y + .85, -2, 3) * speed * .44,
        T.MathUtils.lerp(p.z + forward.z * lead, turn.z, 0.28),
      );
      this.rig.update(
        {
          dt: Math.max(dt, 0.001),
          position: p,
          heading,
          speed01: speed,
          lookAhead: this.aim,
          portrait,
          highCamera: this.highCamera,
          reducedMotion: !!this.settings.reducedMotion,
          roadPulse: e.roadPulse,
          impact: e.impactPulse,
          phase: e.phase,
          groundAt: (x, z) => worldHeight(m, x, z),
        },
        this.camera,
      );
    }
    if (import.meta.env.DEV && (window as any).__llCam) {
      // Development-only framing aid: clinic-local eye/aim from the QA fixture.
      const { eye, aim } = (window as any).__llCam as { eye: number[]; aim: number[] };
      this.clinic.root.localToWorld(this.eye.set(eye[0], eye[1], eye[2]));
      this.clinic.root.localToWorld(this.aim.set(aim[0], aim[1], aim[2]));
      this.rig.place(this.eye, this.aim, dt, this.camera, true);
    }
    this.sky.position.copy(this.camera.position);
    const breeze = 0.3 + rain * 0.55 + chapterLook(m).storm * 0.2;
    this.flora.shared.wind.value = this.grass.wind.value = breeze;
    this.grass.shove.value.set(p.x, p.y - 0.8, p.z, 1);
    this.flora.update(this.camera, this.clock, dt >= 0.4);
    this.grass.update(this.camera, this.clock);
    // The sun's shadow volume follows the truck; low sun, long shadows.
    const lightCentre = careShot ? this.clinic.root.position : vista ? this.aim : p;
    // Keep the sun direction independent of steering. Quantize translation
    // in light space to stop stationary surfaces shimmering under the camera.
    const target = this.sun.target.position.copy(lightCentre);
    const texel = 124 / this.sun.shadow.mapSize.x;
    const axis = this.localAim.set(0,1,0).cross(sky.lightDir).normalize();
    const vertical = this.localAim2.crossVectors(sky.lightDir, axis);
    const sx = target.dot(axis), sy = target.dot(vertical);
    target.addScaledVector(axis, Math.round(sx / texel) * texel - sx)
      .addScaledVector(vertical, Math.round(sy / texel) * texel - sy);
    this.sun.position.copy(target).addScaledVector(sky.lightDir, 200);
    if (rain > .01) for (let i = 0; i < this.rainData.length; i += 6) {
      const a = i / 6;
      const x = lightCentre.x + Math.sin(a * 78.23) * 24;
      const z = lightCentre.z + Math.cos(a * 14.23) * 25;
      const y = lightCentre.y + ((((a * 0.77 - this.clock * 15) % 20) + 20) % 20);
      this.rainData[i] = x; this.rainData[i+1] = y; this.rainData[i+2] = z;
      this.rainData[i+3] = x-.13; this.rainData[i+4] = y-.9; this.rainData[i+5] = z+.04;
    }
    if (rain > .01) this.rain.geometry.attributes.position.needsUpdate = true;
    const falling = rain;
    // No rain streaks inside the care room.
    const inside = this.clinic.root.worldToLocal(this.gripLocal.copy(this.camera.position));
    const indoors = Math.abs(inside.x) < this.clinic.width / 2 && inside.z < 1.55 && inside.z > -4.5 && inside.y < 4.5;
    this.rain.visible = falling > 0.01 && !indoors;
    // A cinematographer's exposure: interiors are metered for the lamps, the lit
    // compound at night is held a little under so warm windows don't blow out.
    const exposureGoal = vista && m.id === 3 ? 1.45 : indoors ? (this.careLight > 0.3 ? 0.6 : 1.05) : restoring && t >= ARRIVAL.compound ? 0.86 : 1;
    const adapt = dt > 0 ? 1 - Math.exp(-dt * 3.6) : 1;
    this.exposureAdapt += (exposureGoal - this.exposureAdapt) * adapt;
    const bloom = indoors && this.careLight > .3 ? .34 : restoring ? .71 : 1;
    this.bloomAdapt += (bloom - this.bloomAdapt) * adapt;
    this.renderer.toneMappingExposure *= this.exposureAdapt;
    (this.rain.material as T.LineBasicMaterial).opacity =
      m.rainStart === undefined
        ? falling * (0.12 + 0.18 * smooth(0, m.length * 0.55, e.progress))
        : falling * 0.3;
    const wet =
      e.wheelSurfaces.reduce((n, s) => n + s.wet, 0) /
      Math.max(1, e.wheelSurfaces.length);
    if (this.burst > 0) {
      // A contact throws up a puff of laterite dust and grit at the bumper.
      for (let i = 0; i < 6 + this.burst * 16; i++) {
        const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 3.5 * (0.5 + this.burst);
        this.dust.puff(p.x + forward.x * 2.2 + (Math.random() - 0.5) * 1.8, p.y - 0.5 + Math.random() * 0.8, p.z + forward.z * 2.2 + (Math.random() - 0.5) * 1.8, Math.cos(a) * v + forward.x * 1.5, 0.8 + Math.random() * 1.8, Math.sin(a) * v + forward.z * 1.5, 0.5, 1.8, 0.6 + Math.random() * 0.8, 0.34);
      }
      this.burst = 0;
    }
    if (dt > 0 && e.phase === 'driving' && dt < 0.4) {
      const slide = (e as { slip?: number }).slip ?? 0;
      if (Math.abs(e.speed) > 2 && !(e as { airborne?: boolean }).airborne) this.dust.wake(p.x, p.y - 0.83, p.z, heading, Math.abs(e.speed), Math.abs(slide) * 1.8, wet, dt);
      for (const w of this.trafficArt.wakes) this.dust.wake(w.x, w.y, w.z, w.yaw, w.speed, 0, wet, dt * 0.5);
    }
    this.extra?.(Math.min(dt, 0.1), alpha);
    this.dust.update(Math.min(dt, 0.1), this.sun.intensity, this.moonFill.intensity);
    // The light moves with the road, not the clock: a jump in the story redraws the whole sky.
    this.dome.update(this.renderer, Math.abs(viewProgress - this.skyAt) > 60);
    this.skyAt = viewProgress;
    this.renderer.info.reset();
    this.post.render({
      dt: Math.max(dt, 0.0001),
      sun: sky.sunDir,
      sunColor: sky.sunColor,
      darkness: sky.darkness,
      shaftStrength: this.low ? 0 : 0.26 * (1 - chapterLook(m).storm * 0.2),
      impact: this.settings.reducedMotion ? 0 : e.impactPulse,
      bloomScale: this.bloomAdapt,
      rush: this.settings.reducedMotion || arriving || preview ? 0 : smooth(13, 34, Math.abs(e.speed)) * (0.6 + 0.4 * smooth(34, 46, Math.abs(e.speed))),
    });
  }
  recordFrame(dt: number, physicsMs: number, renderMs: number) {
    this.frames.record(dt, physicsMs, renderMs);
    const stats = this.frames.stats;
    this.performance = {
      fps: stats.fps,
      p95: stats.p95,
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
    const change = this.governor.sample(dt);
    if (change && this.pendingGraphics !== 'tier') this.pendingGraphics = change;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.living.dispose();
    this.flora.dispose();
    this.trafficArt.dispose();
    this.grass.dispose();
    this.people.forEach((p) => p.skin.skeleton.dispose());
    this.staff.forEach((p) => p?.dispose());
    this.care.dispose();
    this.installation.dispose();
    this.environmentTarget?.dispose();
    this.post.dispose();
    this.dome.dispose();
    this.dust.dispose();
    this.scene.traverse(o => { if (o instanceof T.InstancedMesh) o.dispose(); });
    this.sun.shadow.dispose();
    this.headlights.forEach(light => light.shadow.dispose());
    this.renderer.dispose();
    disposeArt();
    this.scene.clear();
    this.skyScene.clear();
  }
}

function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Smooth 2D value noise in [0, 1]. */
function valueNoise(x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy),
    b = hash2(ix + 1, iy),
    c = hash2(ix, iy + 1),
    d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
