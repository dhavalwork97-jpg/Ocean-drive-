import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import './style.css';
import { GameAudio } from './audio';
import {
  buildBoostPads,
  buildOncomingDefs,
  CAR_SPECS,
  DT,
  getRoadBounds,
  GO_TIME,
  loadGhost,
  loadLeaderboard,
  makeCurvature,
  MAX_TIME,
  oncomingDistance,
  oncomingX,
  PAINT_SWATCHES,
  QUALITY_CONFIGS,
  RACE_MODES,
  RIVAL_DEFS,
  saveGhost,
  saveLeaderboardEntry,
  TRACK_LEN,
  TRACKS,
  WEATHER_LOOK,
  WX_ORDER,
} from './config';
import { exportProceduralGLB } from './exportGlb';
import { createFreshState, stepSimulation } from './physics';
import {
  createGpuAmbientSystem,
  createGpuRainSystem,
  createGpuSparkSystem,
  createGpuSpraySystem,
} from './particles';
import { createDetailedCar, createTrafficVehicle, type CarRig } from './procedural/car';
import { buildRaijinCarRig, loadRaijinPrototype } from './procedural/raijinCar';
import { createCanyonWorld, createCoastalWorld, createMountainWorld } from './procedural/world';
import {
  applyWetRoadShader,
  bindTrackUniforms,
  configureEmissiveBloom,
  createAnamorphicFlarePass,
  createFogPass,
  createGradePass,
  createSkySystem,
  envTimeUniforms,
  patchRoadCurvature,
  setTrackCurveUniforms,
  trackCurveUniforms,
  type WetRoadUniforms,
} from './shaders';
import { createHighwayTexture, createSoftPuffTexture, SURFACES } from './textures';
import type {
  CarId,
  ExportTarget,
  GhostSample,
  QualityLevel,
  RaceMode,
  SimState,
  ToneMapMode,
  TrackId,
  WeatherMode,
} from './types';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

// Persistent settings
let trk: TrackId = 'sweeper';
let raceModeId: RaceMode = 'sprint';
let carId: CarId = 'wedge';
let paintHex = CAR_SPECS.wedge.defaultPaint;
let quality: QualityLevel = 'balanced';
let toneMapMode: ToneMapMode = 'aces';
let exposure = 1.05;
let bloomScale = 1.0;
let wxIndex = 0;
let radioOn = false;

try {
  const t = localStorage.getItem('od-trk') as TrackId | null;
  if (t && t in TRACKS) trk = t;
  const m = localStorage.getItem('od-mode') as RaceMode | null;
  if (m && m in RACE_MODES) raceModeId = m;
  const c = localStorage.getItem('od-car') as CarId | null;
  if (c && c in CAR_SPECS) carId = c;
  const p = localStorage.getItem('od-paint');
  if (p) paintHex = p;
  const q = localStorage.getItem('od-qual') as QualityLevel | null;
  if (q && q in QUALITY_CONFIGS) quality = q;
  const tm = localStorage.getItem('od-tm') as ToneMapMode | null;
  if (tm === 'aces' || tm === 'agx' || tm === 'uncharted2') toneMapMode = tm;
  const exRaw = localStorage.getItem('od-exp');
  if (exRaw !== null) {
    const ex = Number(exRaw);
    if (Number.isFinite(ex) && ex >= 0.6 && ex <= 1.8) exposure = ex;
  }
  const blRaw = localStorage.getItem('od-bloom');
  if (blRaw !== null) {
    const bl = Number(blRaw);
    if (Number.isFinite(bl) && bl >= 0 && bl <= 1.6) bloomScale = bl;
  }
  const w = localStorage.getItem('od-wx');
  if (w) {
    const idx = WX_ORDER.indexOf(w as WeatherMode);
    if (idx >= 0) wxIndex = idx;
  }
  radioOn = localStorage.getItem('od-radio') === '1';
} catch {
  // ignore
}

let trackParams = TRACKS[trk];
let curvature = makeCurvature(trackParams);
const boostPads = buildBoostPads();
const audio = new GameAudio(radioOn);

// Patch global vertex shader chunk ONCE with dynamic uniforms (instant track switching!)
patchRoadCurvature(trackParams);

// Renderer & scene
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;
byId('canvas-host').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#4aa3e8');
scene.fog = new THREE.Fog('#a9d4ee', 60, 340);

const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
function handleResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const qCfg = QUALITY_CONFIGS[quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qCfg.pixelRatio));
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 76 : 60;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', handleResize);
handleResize();

// Lighting
const hemiLight = new THREE.HemisphereLight('#ffffff', '#6d6a5c', 0.56);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight('#fff1d0', 1.4);
sunLight.position.set(-14, 24, -18);
scene.add(sunLight);

const sky = createSkySystem(renderer);
scene.add(sky.dome);

// Wet road reflection render target & asphalt strip
const reflectionRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
const mirrorCam = new THREE.PerspectiveCamera();
const wetUniforms: WetRoadUniforms = {
  tRef: { value: reflectionRT.texture },
  uMat: { value: new THREE.Matrix4() },
  uTime: { value: 0 },
  uWet: { value: 0 },
};

const highwayTex = createHighwayTexture();
highwayTex.map.repeat.set(1, TRACK_LEN / 24);
highwayTex.roughnessMap.repeat.set(1, TRACK_LEN / 24);
const roadMat = new THREE.MeshStandardMaterial({
  map: highwayTex.map,
  roughnessMap: highwayTex.roughnessMap,
  roughness: 0.92,
  metalness: 0.04,
});
applyWetRoadShader(roadMat, SURFACES.asphalt.tile, wetUniforms);
const roadGeo = new THREE.PlaneGeometry(16, TRACK_LEN, 4, 700);
roadGeo.rotateX(-Math.PI / 2);
const roadMesh = new THREE.Mesh(roadGeo, roadMat);
roadMesh.position.set(0, 0.008, -TRACK_LEN / 2 + 180);
roadMesh.frustumCulled = false;
scene.add(roadMesh);

// Worlds (Ocean Coast, Sunset Canyon, Alpine Pass)
const coastalWorld = createCoastalWorld(boostPads);
const canyonWorld = createCanyonWorld(boostPads);
const mountainWorld = createMountainWorld(boostPads);
coastalWorld.rebuildGates(RACE_MODES[raceModeId]);
canyonWorld.rebuildGates(RACE_MODES[raceModeId]);
mountainWorld.rebuildGates(RACE_MODES[raceModeId]);
scene.add(coastalWorld.group, canyonWorld.group, mountainWorld.group);

// Skid marks pool (ring buffer behind rear tires during drifts)
const SKID_MAX = 220;
const skidGeo = new THREE.PlaneGeometry(0.28, 1.15);
skidGeo.rotateX(-Math.PI / 2);
const skidMat = new THREE.MeshBasicMaterial({
  color: new THREE.Color('#0c0d10'),
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});
bindTrackUniforms(skidMat);
const skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, SKID_MAX);
skidMesh.frustumCulled = false;
const skidDummy = new THREE.Object3D();
skidDummy.position.set(0, -100, 0);
skidDummy.updateMatrix();
for (let i = 0; i < SKID_MAX; i++) skidMesh.setMatrixAt(i, skidDummy.matrix);
scene.add(skidMesh);
let skidCursor = 0;
let lastSkidD = -999;

// Player car rig (swappable from Garage!)
const playerGroup = new THREE.Group();
scene.add(playerGroup);
let playerCar: CarRig;

// Dual headlights & neon rim lights mounted on playerGroup
const spotLeft = new THREE.SpotLight('#c8dcff', 0, 58, 0.28, 0.65, 1.0);
const spotRight = spotLeft.clone();
spotLeft.position.set(-0.6, 0.62, -2.25);
spotLeft.target.position.set(-0.6, -1.2, -20);
spotRight.position.set(0.6, 0.62, -2.25);
spotRight.target.position.set(0.6, -1.2, -20);
playerGroup.add(spotLeft, spotLeft.target, spotRight, spotRight.target);

const rimPink = new THREE.PointLight('#ff2a8a', 0, 6.5, 1.5);
rimPink.position.set(-2.35, 1.45, 2.35);
const rimCyan = new THREE.PointLight('#19c8ff', 0, 6.5, 1.5);
rimCyan.position.set(2.35, 1.45, 2.35);
// Subtle chase-angle moonlight rim fill so dark metallic cars stay sculpted at Night
const rearRimFill = new THREE.PointLight('#9cbcff', 0, 7.5, 1.35);
rearRimFill.position.set(0, 2.35, 4.35);
playerGroup.add(rimPink, rimCyan, rearRimFill);

// Exhaust flames & 100% GPU tire spray/drift smoke + 3D parallax rain
const puffTex = createSoftPuffTexture();
const gpuSpray = createGpuSpraySystem(480);
playerGroup.add(gpuSpray.points);

const gpuRain = createGpuRainSystem(1100);
scene.add(gpuRain.points);

const gpuAmbient = createGpuAmbientSystem(260);
scene.add(gpuAmbient.points);

const flameGeo = new THREE.ConeGeometry(0.088, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
const flameUniforms = {
  uTime: { value: 0 },
  uBurn: { value: 0 },
  uBoost: { value: 0 },
  ...trackCurveUniforms,
};
const flamePlasmaMat = new THREE.ShaderMaterial({
  uniforms: flameUniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  vertexShader: `
    varying vec2 vUv;
    varying vec3 vNorm;
    uniform float uTime, uBoost;
    uniform float uAmpA, uFreqA, uAmpB, uFreqB, uElevA, uElevFreq, uBank;
    void main() {
      vUv = uv;
      vNorm = normal;
      vec3 t = position;
      float tip = clamp(t.z, 0.0, 1.0);
      float wobble = sin(uTime * 68.0 - tip * 12.0) * 0.014 * tip * (1.0 + uBoost * 0.8);
      t.x += wobble;
      vec4 mvPosition = modelMatrix * vec4(t, 1.0);
      float bd = -mvPosition.z;
      float bp = 8.0 + (transpose(mat3(viewMatrix)) * viewMatrix[3].xyz).z;
      float cBd = uAmpA * (1.0 - cos(uFreqA * bd)) + uAmpB * (1.0 - cos(uFreqB * bd));
      float cBp = uAmpA * (1.0 - cos(uFreqA * bp)) + uAmpB * (1.0 - cos(uFreqB * bp));
      float dC = uAmpA * uFreqA * sin(uFreqA * bp) + uAmpB * uFreqB * sin(uFreqB * bp);
      float bx = cBd - cBp - dC * (bd - bp);
      float eBd = uElevA * sin(uElevFreq * bd);
      float eBp = uElevA * sin(uElevFreq * bp);
      float dE = uElevA * uElevFreq * cos(uElevFreq * bp);
      float by = (eBd - eBp - dE * (bd - bp)) * smoothstep(0.0, 26.0, abs(bd - bp));
      float curv = uAmpA * uFreqA * uFreqA * cos(uFreqA * bd) + uAmpB * uFreqB * uFreqB * cos(uFreqB * bd);
      mvPosition.x += bx;
      mvPosition.y += by + mvPosition.x * clamp(curv * uBank * 14.0, -0.07, 0.07);
      gl_Position = projectionMatrix * viewMatrix * mvPosition;
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    uniform float uTime, uBurn, uBoost;
    void main() {
      float z = clamp(1.0 - vUv.y, 0.0, 1.0); // 0 at tailpipe tip -> 1 at flame tail
      float coreFade = pow(1.0 - z, 1.45);
      float baseSmooth = smoothstep(0.0, 0.08, z);
      float turb = 0.72 + 0.28 * sin(z * 22.0 - uTime * 54.0 + vUv.x * 12.56);
      float diamonds = 0.55 + 0.45 * pow(max(0.0, sin(z * 24.0 - uTime * 42.0)), 4.0) * uBoost;
      vec3 tipCol = mix(vec3(2.8, 3.6, 5.2), vec3(2.2, 4.8, 6.2), uBoost);
      vec3 midCol = mix(vec3(4.5, 2.0, 0.35), vec3(1.4, 2.6, 5.5), uBoost * 0.72);
      vec3 endCol = mix(vec3(3.2, 0.65, 0.08), vec3(4.8, 0.55, 2.6), uBoost);
      vec3 col = z < 0.28 ? mix(tipCol, midCol, z / 0.28) : mix(midCol, endCol, (z - 0.28) / 0.72);
      float alpha = coreFade * baseSmooth * turb * clamp(uBurn, 0.0, 1.6);
      gl_FragColor = vec4(col * diamonds * (0.9 + uBoost * 0.45), alpha);
    }
  `,
});

// Subtle exhaust heat-haze shimmer planes (zero extra post-processing pass!)
const heatGeo = new THREE.PlaneGeometry(0.42, 0.26);
const heatMat = new THREE.MeshBasicMaterial({
  map: puffTex,
  color: new THREE.Color('#ffdfb0'),
  transparent: true,
  opacity: 0.0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});
bindTrackUniforms(heatMat);
const heatPuffs: THREE.Mesh[] = [];
for (const hx of [-0.48, 0.48]) {
  const hp = new THREE.Mesh(heatGeo, heatMat);
  hp.position.set(hx, 0.44, 2.62);
  playerGroup.add(hp);
  heatPuffs.push(hp);
}

const flames: THREE.Mesh[] = [];
for (const x of [-0.56, -0.40, 0.40, 0.56]) {
  for (let j = 0; j < 2; j++) {
    const f = new THREE.Mesh(flameGeo, flamePlasmaMat);
    f.position.set(x, 0.425, 2.46);
    f.userData = { len: j ? 0.58 : 1.08, w: j ? 0.64 : 1.08 };
    f.visible = false;
    playerGroup.add(f);
    flames.push(f);
  }
}

// 100% GPU ballistic collision sparks (cooling blackbody glow + gravity in vertex shader)
const gpuSparks = createGpuSparkSystem(280);
scene.add(gpuSparks.points);

const DEFAULT_EXHAUST_OFFSETS: Array<[number, number]> = [
  [-0.56, 0.425],
  [-0.40, 0.425],
  [0.40, 0.425],
  [0.56, 0.425],
];

let shownMode: WeatherMode | '' = '';
let raijinProto: THREE.Group | null = null;
let rebuildSeq = 0;

function syncExhaustLayout(rig: CarRig): void {
  const ez = rig.exhaustZ ?? 2.46;
  const offsets = rig.exhaustOffsets ?? DEFAULT_EXHAUST_OFFSETS;
  flames.forEach((f, idx) => {
    const pipeIdx = Math.floor(idx / 2);
    const active = pipeIdx < offsets.length;
    f.userData.enabled = active;
    if (active) {
      f.position.set(offsets[pipeIdx][0], offsets[pipeIdx][1], ez);
    } else {
      f.visible = false;
    }
  });
  heatPuffs.forEach((hp, idx) => {
    if (offsets.length === 2) {
      hp.userData.enabled = idx === 0;
      hp.position.set((offsets[0][0] + offsets[1][0]) * 0.5, offsets[0][1] + 0.02, ez + 0.24);
      if (idx > 0) hp.visible = false;
    } else {
      hp.userData.enabled = true;
      hp.position.set(idx === 0 ? -0.48 : 0.48, 0.44, ez + 0.24);
    }
  });
}

function mountPlayerRig(rig: CarRig): void {
  if (playerCar) playerGroup.remove(playerCar.root);
  playerCar = rig;
  playerGroup.add(playerCar.root);
  syncExhaustLayout(playerCar);
}

function rebuildPlayerCar(): void {
  const seq = ++rebuildSeq;
  const spec = CAR_SPECS[carId];
  if (carId === 'raijin') {
    if (raijinProto) {
      mountPlayerRig(buildRaijinCarRig(raijinProto, paintHex));
      shownMode = '';
      return;
    }
    // Mount lightweight placeholder until the 2.5 MB GLB finishes loading
    mountPlayerRig(
      createDetailedCar({ carId: 'wedge', paintHex, accentHex: spec.accentHex, withWing: true })
    );
    loadRaijinPrototype()
      .then((proto) => {
        raijinProto = proto;
        if (seq === rebuildSeq && carId === 'raijin') {
          mountPlayerRig(buildRaijinCarRig(proto, paintHex));
          shownMode = '';
        }
      })
      .catch((err) => {
        console.error('Failed to load Raijin S92 GLB:', err);
      });
    return;
  }
  mountPlayerRig(
    createDetailedCar({
      carId,
      paintHex,
      livery: carId === 'wedge' && paintHex.toLowerCase() === '#f7f8f5',
      accentHex: spec.accentHex,
      withWing: true,
    })
  );
  shownMode = '';
}
rebuildPlayerCar();

// Ghost Car (translucent cyan hologram racing your best recorded run!)
const ghostRig = createDetailedCar({ carId: 'wedge', ghost: true, withWing: true });
ghostRig.root.visible = false;
scene.add(ghostRig.root);
let ghostSamples: GhostSample[] = loadGhost(trk, raceModeId);
let currentGhostRun: GhostSample[] = [];
let lastGhostSampleIdx = -1;

// Rival cars (mixed silhouettes!)
const rivals = RIVAL_DEFS.map((def) => {
  const rig = createDetailedCar({ carId: def.carId, paintHex: def.c, accentHex: '#15181e', withWing: true });
  scene.add(rig.root);
  return { def, rig };
});

// Police cars
const police = [340, 920, 1520, 2240, 2980].map((d) => {
  const rig = createDetailedCar({ paintHex: '#f4f6f9', accentHex: '#1b263b', isPolice: true, withWing: false });
  rig.root.position.set(-5.2, 0, -d);
  scene.add(rig.root);
  return { d, rig };
});
const policeFlash = new THREE.PointLight('#ff1424', 0, 24, 2);
scene.add(policeFlash);

// Diverse traffic (Coupes, SUVs, Pickup Trucks!)
const oncomingDefs = buildOncomingDefs();
const poolMat = new THREE.MeshBasicMaterial({
  map: puffTex,
  color: '#ffe9b0',
  transparent: true,
  opacity: 0.28,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
bindTrackUniforms(poolMat);
const oncoming = oncomingDefs.map((def) => {
  const rig = createTrafficVehicle(def.kind, def.c);
  if (def.v < 0) rig.root.rotation.y = Math.PI;
  const beamPool = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 10.5).rotateX(-Math.PI / 2), poolMat);
  beamPool.position.set(0, 0.05, -7.2);
  beamPool.visible = false;
  rig.root.add(beamPool);
  scene.add(rig.root);
  return { def, rig, beamPool };
});

// Post-processing pipeline
const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
sceneRT.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
const fogPass = createFogPass(sceneRT);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, window.innerWidth >> 1), Math.max(1, window.innerHeight >> 1)),
  0.55,
  0.52,
  0.95
);
configureEmissiveBloom(bloomPass);
const flarePass = createAnamorphicFlarePass();
const gradePass = createGradePass();
composer.addPass(fogPass);
composer.addPass(bloomPass);
composer.addPass(flarePass);
composer.addPass(gradePass);

const modeAt = (_d: number): WeatherMode => WX_ORDER[wxIndex];

// Rival pips on progress bar
const rivalPipsEl = byId('rival-pips');
const rivalPipNodes = RIVAL_DEFS.map((r) => {
  const el = document.createElement('div');
  el.className = 'pip';
  el.style.background = r.c;
  rivalPipsEl.appendChild(el);
  return el;
});

// Simulation state
let rec: number[] = [];
let driven = false;
let st: SimState = createFreshState();
let time = 0;
let playing = true;
let held = 0;
let finishShown = false;
let bestTime = loadLeaderboard(trk, raceModeId)[0]?.time ?? 0;

function refreshBest(): void {
  bestTime = loadLeaderboard(trk, raceModeId)[0]?.time ?? 0;
  ghostSamples = loadGhost(trk, raceModeId);
}

function clearSkidMarks(): void {
  skidDummy.position.set(0, -100, 0);
  skidDummy.rotation.set(0, 0, 0);
  skidDummy.updateMatrix();
  for (let i = 0; i < SKID_MAX; i++) skidMesh.setMatrixAt(i, skidDummy.matrix);
  skidMesh.instanceMatrix.needsUpdate = true;
  skidCursor = 0;
  lastSkidD = -999;
}

function simTo(targetTime: number): void {
  const n = Math.floor(targetTime / DT + 1e-6);
  if (n < st.i) st = createFreshState();
  const ctx = {
    curvature,
    pace: trackParams.pace,
    roadWidth: trackParams.roadWidth,
    mode: RACE_MODES[raceModeId],
    carSpec: CAR_SPECS[carId],
    boostPads,
    oncoming: oncomingDefs,
    modeAt,
    rec,
    driven,
  };
  while (st.i < n) {
    st.eventSound = 'none';
    stepSimulation(st, st.i, ctx);
    if (st.eventSound !== 'none') audio.playEvent(st.eventSound);
    if (driven && !st.done && st.i % 12 === 0) {
      const gIdx = Math.floor(st.i / 12);
      if (gIdx > lastGhostSampleIdx) {
        currentGhostRun[gIdx] = { d: st.d, x: st.x };
        lastGhostSampleIdx = gIdx;
      }
    }
    st.i++;
  }
}

function updateCarEffects(): void {
  const sliding = Math.abs(st.slide) > 0.42 && st.v > 18;
  const look = WEATHER_LOOK[modeAt(st.d)];
  gpuSpray.update(time, st.v, st.slide, wetUniforms.uWet.value, look.night);
  gpuRain.update(time, camera.position, look.rain, st.v);

  // Lay down fading rubber skid marks behind rear tires while drifting
  if (sliding && st.d - lastSkidD > 0.9) {
    lastSkidD = st.d;
    const yaw = -st.heading;
    const cosH = Math.cos(st.heading);
    const sinH = Math.sin(st.heading);
    for (const side of [-0.95, 0.95]) {
      const wx = st.x + side * cosH - 1.3 * sinH;
      const wz = -st.d + 1.3 * cosH + side * sinH;
      skidDummy.position.set(wx, 0.03, wz);
      skidDummy.rotation.set(0, yaw, 0);
      skidDummy.updateMatrix();
      skidMesh.setMatrixAt(skidCursor, skidDummy.matrix);
      skidCursor = (skidCursor + 1) % SKID_MAX;
    }
    skidMesh.instanceMatrix.needsUpdate = true;
  }

  const burn = st.boosting ? 1.55 : Math.min(1, Math.max(0, (st.a - 1) / 6));
  const boostAmt = st.boosting ? 1.0 : 0.0;
  flameUniforms.uTime.value = time;
  flameUniforms.uBurn.value = burn;
  flameUniforms.uBoost.value = boostAmt;
  flames.forEach((f, idx) => {
    const flick = 0.8 + 0.2 * Math.sin(time * 83 + idx * 2.4) * Math.sin(time * 47 + idx);
    f.visible = f.userData.enabled !== false && burn > 0.02;
    f.scale.set(
      f.userData.w * (st.boosting ? 1.32 : 1),
      f.userData.w * (st.boosting ? 1.32 : 1),
      f.userData.len * flick * (0.28 + burn)
    );
  });
  // Subtle undulating heat-haze shimmer behind tailpipes
  heatMat.opacity = burn > 0.08 ? Math.min(0.16, burn * 0.095) : 0;
  heatMat.color.set(st.boosting ? '#a8e8ff' : '#ffe2b8');
  heatPuffs.forEach((hp, idx) => {
    const wave = Math.sin(time * 28 + idx * 2.1);
    hp.visible = hp.userData.enabled !== false && burn > 0.08;
    hp.scale.set(1.0 + 0.16 * wave, 0.92 + 0.18 * Math.cos(time * 34 + idx), 1);
    const baseY = playerCar?.exhaustOffsets ? playerCar.exhaustOffsets[0][1] + 0.02 : 0.44;
    hp.position.y = baseY + 0.03 * Math.abs(wave);
  });
}

function updateWorld(): void {
  const m = modeAt(st.d);
  const look = WEATHER_LOOK[m];

  if (m !== shownMode) {
    shownMode = m;
    sky.setMode(m, scene);
    scene.background = new THREE.Color(look.sky);
    scene.fog = new THREE.Fog(look.haze, 60, 340);

    const hz = new THREE.Color(look.haze);
    fogPass.uniforms.uHaze.value.set(hz.r, hz.g, hz.b);
    fogPass.uniforms.uDen.value = look.density;
    fogPass.uniforms.uRain.value = look.rain;
    fogPass.uniforms.uGlow.value = look.night * 0.58;

    hemiLight.color.set(look.night > 0.5 ? '#6e84cc' : '#ffffff');
    hemiLight.groundColor.set(look.night > 0.5 ? '#1a1426' : '#6d6a5c');
    hemiLight.intensity = look.hemiIntensity;
    sunLight.intensity = look.sunIntensity;
    wetUniforms.uWet.value = look.wetness;

    const theme = trackParams.theme;
    coastalWorld.group.visible = theme === 'coast';
    canyonWorld.group.visible = theme === 'canyon';
    mountainWorld.group.visible = theme === 'alpine';
    roadMesh.scale.x = trackParams.roadWidth / 16.0;

    spotLeft.intensity = spotRight.intensity = look.night ? 14 : 0;
    rimPink.intensity = rimCyan.intensity = look.night ? 2.8 : look.rain > 0.5 ? 0.9 : 0;
    rearRimFill.intensity = look.night ? 2.6 : look.rain > 0.5 ? 1.1 : 0;
    playerCar.headMaterials.forEach((mat) => {
      mat.emissiveIntensity = look.night ? 7.2 : look.rain > 0.5 ? 3.2 : 1.4;
    });
    const lampIntensity = look.night ? 6.8 : look.rain > 0.5 ? 3.2 : 0.35;
    const neonIntensity = look.night ? 5.2 : look.rain > 0.5 ? 1.8 : 0.28;
    const bbIntensity = look.night ? 1.45 : look.rain > 0.5 ? 0.95 : 0.32;
    coastalWorld.lampMaterials.forEach((mat) => (mat.emissiveIntensity = lampIntensity));
    coastalWorld.neonMaterials.forEach((mat) => (mat.emissiveIntensity = neonIntensity));
    coastalWorld.billboardMaterials.forEach((mat) => (mat.emissiveIntensity = bbIntensity));
    canyonWorld.lampMaterials.forEach((mat) => (mat.emissiveIntensity = lampIntensity));
    canyonWorld.billboardMaterials.forEach((mat) => (mat.emissiveIntensity = bbIntensity));
    mountainWorld.lampMaterials.forEach((mat) => (mat.emissiveIntensity = lampIntensity));
  }

  // Living world animation (zero per-frame allocations)
  sky.update(time);
  envTimeUniforms.uWindTime.value = time;
  envTimeUniforms.uWindAmp.value = look.rain > 0.5 ? 1.45 : 1.0;
  gpuAmbient.update(time, camera.position, trackParams.theme, look.night);

  if (coastalWorld.group.visible) {
    if (coastalWorld.ocean) {
      coastalWorld.ocean.update(time, look.oceanColor, look.oceanDeep, look.night);
    }
    if (coastalWorld.lighthouses) {
      coastalWorld.lighthouses.forEach((lh, idx) => {
        lh.beamPivot.rotation.y = time * 0.9 + idx * 1.4;
        lh.beaconMat.emissiveIntensity = look.night > 0.5 ? 9.5 : look.rain > 0.5 ? 5.5 : 2.2;
        lh.beamPivot.visible = look.night > 0.2 || look.rain > 0.2;
      });
    }
    // Subtle breathing wave across Miami Art-Deco neon skyline strips
    const baseNeon = look.night ? 5.2 : look.rain > 0.5 ? 1.8 : 0.28;
    if (look.night > 0.2 || look.rain > 0.2) {
      coastalWorld.neonMaterials.forEach((mat, idx) => {
        mat.emissiveIntensity = baseNeon * (0.86 + 0.18 * Math.sin(time * 2.4 + idx * 1.3));
      });
    }
  }

  const activeWorld =
    trackParams.theme === 'coast'
      ? coastalWorld
      : trackParams.theme === 'canyon'
      ? canyonWorld
      : mountainWorld;
  const viewFar = look.night > 0.5 ? 260 : 360;
  for (const c of activeWorld.chunks) {
    c.mesh.visible = (c.n + 1) * 200 > st.d - 25 && c.n * 200 < st.d + viewFar;
  }
  for (const lm of activeWorld.landmarks) {
    lm.obj.visible = lm.d > st.d - 55 && lm.d < st.d + viewFar + 40;
  }
  activeWorld.boostMeshes.forEach((bm, idx) => {
    const padD = boostPads[idx].d;
    bm.visible = padD > st.d - 18 && padD < st.d + viewFar;
  });

  const firstPadMat = activeWorld.boostMeshes[0]?.material as THREE.MeshBasicMaterial | undefined;
  if (firstPadMat) {
    if (firstPadMat.map) firstPadMat.map.offset.y = -(time * 2.2) % 1;
    const pulse = 1.9 + 0.85 * Math.sin(time * 7.2) + (look.night > 0.5 ? 0.55 : 0);
    firstPadMat.color.set('#2efaff').multiplyScalar(pulse);
  }

  const bounds = getRoadBounds(trackParams.roadWidth);
  const policeX = -(bounds.wallX + 0.15);
  const blink = ((time * 4) | 0) % 2;
  let nearPolice: (typeof police)[number] | null = null;
  for (const p of police) {
    const visible = p.d > st.d - 12 && p.d < st.d + 300;
    p.rig.root.visible = visible;
    p.rig.root.position.x = policeX;
    p.rig.policeBars.forEach((barMat, idx) => {
      barMat.emissiveIntensity = idx === blink ? 10.5 : 0.22;
    });
    if (visible && !nearPolice) nearPolice = p;
  }
  policeFlash.intensity = nearPolice ? (look.night > 0.5 ? 4.5 : 0.9) : 0;
  if (nearPolice) {
    policeFlash.color.set(blink ? '#1858ff' : '#ff1424');
    policeFlash.position.set(policeX + 0.5, 2.2, -nearPolice.d);
  }

  for (const c of oncoming) {
    const d = oncomingDistance(c.def, time);
    const vis = d > st.d - 6 && d < st.d + 280;
    c.rig.root.visible = vis;
    c.rig.root.position.set(oncomingX(c.def, trackParams.roadWidth), 0, -d);
    c.beamPool.visible = c.def.v < 0 && m !== 'clear';
    const wheelRot = c.def.v < 0 ? d / 0.41 : -d / 0.41;
    c.rig.wheels.forEach((w) => (w.rotation.x = wheelRot));
    c.rig.headMaterials.forEach((hm) => (hm.emissiveIntensity = look.night ? 5.8 : look.rain > 0.5 ? 2.6 : 1.3));
  }

  const activeInput = driven ? held : st.i > 0 ? (rec[st.i - 1] ?? 0) : 0;
  audio.updateContinuous({
    speed: st.v,
    accel: st.a,
    slide: st.slide,
    boosting: st.boosting,
    drafting: st.drafting,
    rain: look.rain,
    wetness: wetUniforms.uWet.value,
    playing: playing && !st.done,
    carId,
    throttle: Boolean(activeInput & 4),
    braking: Boolean(activeInput & 8),
    inCountdown: time < GO_TIME,
  });
}

const aimVec = new THREE.Vector3();
let cw = 0;
let ch = 0;

function renderReflections(): void {
  const qCfg = QUALITY_CONFIGS[quality];
  if (!qCfg.reflections) return;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const scale = quality === 'ultra' ? 1 : 0.5;
  const w = Math.max(1, Math.floor(size.x * scale));
  const h = Math.max(1, Math.floor(size.y * scale));
  if (reflectionRT.width !== w || reflectionRT.height !== h) {
    reflectionRT.setSize(w, h);
  }
  mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
  mirrorCam.lookAt(aimVec.x, -aimVec.y, aimVec.z);
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  mirrorCam.updateMatrixWorld();

  wetUniforms.uMat.value
    .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    .multiply(mirrorCam.projectionMatrix)
    .multiply(mirrorCam.matrixWorldInverse);
  wetUniforms.uTime.value = time;

  roadMesh.visible = false;
  skidMesh.visible = false;
  coastalWorld.strips.forEach((s) => (s.visible = false));
  canyonWorld.strips.forEach((s) => (s.visible = false));
  mountainWorld.strips.forEach((s) => (s.visible = false));
  renderer.setRenderTarget(reflectionRT);
  renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(null);
  roadMesh.visible = true;
  skidMesh.visible = true;
  coastalWorld.strips.forEach((s) => (s.visible = true));
  canyonWorld.strips.forEach((s) => (s.visible = true));
  mountainWorld.strips.forEach((s) => (s.visible = true));
}

function renderFrame(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const qCfg = QUALITY_CONFIGS[quality];
  if (cw !== w || ch !== h) {
    cw = w;
    ch = h;
    const pr = Math.min(window.devicePixelRatio || 1, qCfg.pixelRatio);
    composer.setPixelRatio(pr);
    composer.setSize(cw, ch);
    sceneRT.setSize((cw * pr) | 0, (ch * pr) | 0);
  }
  const mode = modeAt(st.d);
  const look = WEATHER_LOOK[mode];
  const bloomActive = qCfg.bloom && bloomScale > 0.01;
  bloomPass.enabled = bloomActive;
  flarePass.enabled = bloomActive;
  if (bloomActive) {
    if (mode === 'night') {
      bloomPass.strength = 0.72 * bloomScale;
      bloomPass.radius = 0.66;
      bloomPass.threshold = 0.78;
      flarePass.uniforms.uStrength.value = 0.58 * bloomScale;
      flarePass.uniforms.uThreshold.value = 1.95;
      flarePass.uniforms.uTint.value.set(0.92, 0.90, 1.16);
    } else if (mode === 'rain') {
      bloomPass.strength = 0.56 * bloomScale;
      bloomPass.radius = 0.54;
      bloomPass.threshold = 0.92;
      flarePass.uniforms.uStrength.value = 0.36 * bloomScale;
      flarePass.uniforms.uThreshold.value = 2.1;
      flarePass.uniforms.uTint.value.set(0.86, 0.95, 1.12);
    } else {
      bloomPass.strength = 0.36 * bloomScale;
      bloomPass.radius = 0.36;
      bloomPass.threshold = 1.28;
      flarePass.uniforms.uStrength.value = 0.16 * bloomScale;
      flarePass.uniforms.uThreshold.value = 2.4;
      flarePass.uniforms.uTint.value.set(1.06, 0.99, 0.88);
    }
    flarePass.uniforms.uAspect.value = cw / Math.max(1, ch);
  }

  const braking = st.i > 0 && Boolean(rec[st.i - 1] & 8);
  const night = look.night;
  playerCar.tailMaterials.forEach((mat, idx) => {
    if (idx === 0) {
      mat.emissiveIntensity = braking ? 8.2 : night ? 4.4 : 2.8;
    } else {
      mat.emissiveIntensity = braking ? 12.5 : night ? 3.2 : 1.6;
    }
  });

  if (scene.fog instanceof THREE.Fog) {
    scene.fog.near = 1e4;
    scene.fog.far = 2e4;
  }
  renderer.setRenderTarget(sceneRT);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);

  const u = fogPass.uniforms;
  u.uInv.value.copy(camera.projectionMatrixInverse);
  u.uWorld.value.copy(camera.matrixWorld);
  u.uTime.value = time % 100;
  u.uAsp.value = cw / Math.max(1, ch);
  u.uSpeed.value = Math.max(0, Math.min(1, (st.v - 40) / 28 + (st.boosting ? 0.55 : 0)));
  playerGroup.updateMatrixWorld();
  playerGroup.localToWorld(u.uH0.value.set(-0.6, 0.52, -2.25));
  playerGroup.localToWorld(u.uH1.value.set(0.6, 0.52, -2.25));
  u.uDir.value.set(0, -0.06, -1).normalize().applyQuaternion(playerGroup.quaternion);

  gradePass.uniforms.uTime.value = time % 100;
  composer.render();
}

// DOM refs
const scoreEl = byId('score');
const msgEl = byId('msg');
const comboBadgeEl = byId('combo-badge');
const draftBadgeEl = byId('draft-badge');
const spdEl = byId('v');
const timeEl = byId('t');
const seekEl = byId<HTMLInputElement>('seek');
const playBtn = byId<HTMLButtonElement>('play');
const modeSelect = byId<HTMLSelectElement>('mode');
const trkSelect = byId<HTMLSelectElement>('trk');
const wxSelect = byId<HTMLSelectElement>('wx');
const resetBtn = byId<HTMLButtonElement>('reset');
const muteBtn = byId<HTMLButtonElement>('mute-btn');
const radioBtn = byId<HTMLButtonElement>('radio-btn');
const nitroFillEl = byId('nitro-fill');
const modeBadgeEl = byId('mode-badge');
const progressPctEl = byId('progress-pct');
const progressFillEl = byId('progress-fill');
const playerPipEl = byId('player-pip');
const finishCardEl = byId('finish-card');
const finishPlaceEl = byId('finish-place');
const finishRecordEl = byId('finish-record');
const finishStatsEl = byId('finish-stats');
const finishRetryBtn = byId<HTMLButtonElement>('finish-retry');
const finishSwitchBtn = byId<HTMLButtonElement>('finish-switch');
const finishMapsBtn = byId<HTMLButtonElement>('finish-maps');

// Hub Modal refs
const hubBackdrop = byId('hub-backdrop');
const menuOpenBtn = byId<HTMLButtonElement>('menu-open-btn');
const hubCloseBtn = byId<HTMLButtonElement>('hub-close');
const hubRaceBtn = byId<HTMLButtonElement>('hub-race-btn');
const mapCardsEl = byId('map-cards');
const carCardsEl = byId('car-cards');
const paintSwatchesEl = byId('paint-swatches');
const recordsHeadEl = byId('records-head');
const recordsListEl = byId('records-list');

function showFinishCard(isNewRecord: boolean): void {
  const mode = RACE_MODES[raceModeId];
  const totalTime = st.done - GO_TIME;
  finishPlaceEl.textContent = `P${st.place}`;
  finishRecordEl.hidden = !isNewRecord;
  const rows: Array<[string, string]> = [
    ['Time', `${totalTime.toFixed(1)} s`],
    ['Score', Math.round(st.score).toLocaleString()],
    ['Max Speed', `${Math.round(st.maxSpeed * 2.23694)} mph`],
    ['Near Misses', String(st.nearMisses)],
  ];
  if (mode.id === 'laps' && st.bestLap > 0) {
    rows.push(['Best Lap', `${st.bestLap.toFixed(1)} s`]);
  } else if (bestTime > 0) {
    rows.push(['Best Time', `${bestTime.toFixed(1)} s`]);
  }
  rows.push(['Car', CAR_SPECS[carId].name]);
  finishStatsEl.innerHTML = rows
    .map(([label, val]) => `<div class="stat"><span>${label}</span><b>${val}</b></div>`)
    .join('');
  finishCardEl.hidden = false;
  finishSwitchBtn.textContent = raceModeId === 'sprint' ? 'Try 2 Laps' : 'Try Sprint 100%';
}

function updateHUD(): void {
  const mode = RACE_MODES[raceModeId];
  const place = st.place || 1 + st.rivals.filter((rv) => rv.d > st.d).length;

  const pct = Math.min(100, Math.max(0, (st.d / mode.totalDistance) * 100));
  progressFillEl.style.width = `${pct.toFixed(1)}%`;
  playerPipEl.style.left = `${pct.toFixed(1)}%`;
  if (mode.id === 'sprint') {
    modeBadgeEl.textContent = `${trackParams.label.toUpperCase()} · SPRINT`;
    progressPctEl.textContent = `${Math.floor(pct)}%`;
  } else {
    modeBadgeEl.textContent = `${trackParams.label.toUpperCase()} · LAP ${st.lap}/${mode.totalLaps}`;
    const lapPct = Math.min(100, Math.floor(((st.d % mode.lapLength) / mode.lapLength) * 100));
    progressPctEl.textContent = st.done ? '100%' : `${lapPct}%`;
  }

  st.rivals.forEach((rv, idx) => {
    const rPct = Math.min(100, Math.max(0, (rv.d / mode.totalDistance) * 100));
    rivalPipNodes[idx].style.left = `${rPct.toFixed(1)}%`;
  });

  scoreEl.textContent =
    `P${place}/6 · ${Math.round(st.score).toLocaleString()} pts` + (bestTime ? ` · best ${bestTime.toFixed(1)}s` : '');
  nitroFillEl.style.width = `${st.nitro.toFixed(0)}%`;

  if (st.combo > 1 && st.comboTimer > 0 && !st.done) {
    comboBadgeEl.textContent = `COMBO x${st.combo}`;
    comboBadgeEl.hidden = false;
  } else {
    comboBadgeEl.hidden = true;
  }

  draftBadgeEl.hidden = !(st.drafting > 0.25 && !st.done);

  if (st.done && !finishShown) {
    finishShown = true;
    const totalTime = st.done - GO_TIME;
    let isRecord = false;
    if (driven) {
      const res = saveLeaderboardEntry(trk, raceModeId, {
        time: totalTime,
        score: Math.round(st.score),
        maxSpeedMph: Math.round(st.maxSpeed * 2.23694),
        carName: CAR_SPECS[carId].name,
        place: st.place,
        date: new Date().toLocaleDateString(),
      });
      isRecord = res.isNewRecord;
      if (isRecord) {
        bestTime = totalTime;
        saveGhost(trk, raceModeId, currentGhostRun.filter(Boolean));
        ghostSamples = loadGhost(trk, raceModeId);
      }
    }
    showFinishCard(isRecord);
  }

  if (time < GO_TIME) {
    msgEl.textContent = String(Math.ceil(GO_TIME - time));
  } else if (st.eventTimer > 0 && st.eventText) {
    msgEl.textContent = st.eventText;
  } else if (!driven && !st.done) {
    msgEl.textContent = 'Gas to race · Shift for Nitro';
  } else {
    msgEl.textContent = '';
  }

  spdEl.textContent = String(Math.round(st.v * 2.23694));
  timeEl.textContent = `${time.toFixed(1)} s`;
  seekEl.value = String(time);
}

function draw(): void {
  playerGroup.position.set(st.x, 0, -st.d);
  playerGroup.rotation.order = 'YXZ';
  playerGroup.rotation.set(st.pitch, -st.heading, st.roll);
  const wheelRot = (playerCar.wheelSpinSign ?? 1) * (-st.d / (playerCar.wheelRadius ?? 0.41));
  playerCar.wheels.forEach((w) => (w.rotation.x = wheelRot));
  const speedRatio = Math.min(1, st.v / 55);
  const wheelAngle = st.steer * (0.46 + (0.16 - 0.46) * Math.pow(speedRatio, 0.72));
  playerCar.frontPivots.forEach((p) => (p.rotation.y = -wheelAngle));

  // Ghost car playback (race your best time!)
  const gIdx = Math.floor(time / 0.1);
  if (driven && ghostSamples.length > gIdx && ghostSamples[gIdx]) {
    const gs = ghostSamples[gIdx];
    ghostRig.root.visible = gs.d > st.d - 15 && gs.d < st.d + 240;
    ghostRig.root.position.set(gs.x, 0, -gs.d);
  } else {
    ghostRig.root.visible = false;
  }

  // Drain any queued collision spark impacts into 100% GPU spark burst system
  while (st.impacts.length > 0) {
    const imp = st.impacts.pop()!;
    gpuSparks.spawn(imp.x, imp.d, imp.intensity, time);
  }

  const night = WEATHER_LOOK[modeAt(st.d)].night;
  rivals.forEach((r, idx) => {
    const rv = st.rivals[idx];
    const vis = rv.d > st.d - 6 && rv.d < st.d + 300;
    r.rig.root.visible = vis;
    r.rig.root.position.set(rv.x, 0, -rv.d);
    r.rig.root.rotation.set(0, -rv.heading, 0);
    r.rig.wheels.forEach((w) => (w.rotation.x = -rv.d / 0.41));
    r.rig.headMaterials.forEach((hm) => (hm.emissiveIntensity = night ? 5.8 : 1.3));
    // Light up rival brake lights when dodging or boxed in!
    r.rig.tailMaterials.forEach((tm) => (tm.emissiveIntensity = rv.braking ? 10.5 : night ? 4.8 : 2.8));
  });

  // Dynamic chase camera with subtle corner roll, Nitro punch & crisp collision shake
  const fast = Math.min(st.v / 56, 1);
  const boostPunch = st.boosting ? 7.5 : 0;
  const hitAge = st.i - st.hitAt;
  const hitShake = hitAge < 65 ? 0.28 * (1 - hitAge / 65) : 0;
  const sk = 0.012 * fast * fast + hitShake + (st.boosting ? 0.018 : 0);
  camera.fov = (camera.aspect < 1 ? 72 : 58) + 14 * fast * fast + boostPunch;
  camera.updateProjectionMatrix();
  camera.position.set(
    st.cx + Math.sin(time * 55) * sk,
    3.15 + Math.sin(time * 71) * sk * 0.6,
    -st.d + 7.5 + st.lag
  );
  aimVec.set(st.x * 0.72 + st.cx * 0.28, 1.05, -st.d - 7.5);
  camera.lookAt(aimVec);
  camera.rotation.z += -st.steer * fast * 0.035;

  updateCarEffects();
  updateWorld();
  renderReflections();
  renderFrame();
  updateHUD();
}

function setPlaying(p: boolean): void {
  playing = p;
  playBtn.textContent = p ? 'Pause' : 'Play';
}

function seek(t: number): void {
  time = Math.min(MAX_TIME, Math.max(0, t));
  if (time < st.done || !st.done) finishShown = false;
  simTo(time);
  draw();
}

function switchTrackInstant(nextTrk: TrackId): void {
  trk = nextTrk;
  trackParams = TRACKS[trk];
  curvature = makeCurvature(trackParams);
  setTrackCurveUniforms(trackParams);
  try {
    localStorage.setItem('od-trk', trk);
  } catch {
    // ignore
  }
  trkSelect.value = trk;
  shownMode = '';
  refreshBest();
  restartRace();
}

function restartRace(): void {
  rec = [];
  currentGhostRun = [];
  lastGhostSampleIdx = -1;
  driven = false;
  finishShown = false;
  finishCardEl.hidden = true;
  clearSkidMarks();
  st = createFreshState();
  seek(0);
  setPlaying(true);
}

// Render Hub Modal contents (Maps / Garage / Top 5)
function renderMapCards(): void {
  mapCardsEl.innerHTML = '';
  (Object.keys(TRACKS) as TrackId[]).forEach((id) => {
    const t = TRACKS[id];
    const lb = loadLeaderboard(id, raceModeId);
    const bestStr = lb[0] ? `${lb[0].time.toFixed(1)} s` : 'No record';
    const card = document.createElement('div');
    card.className = `select-card${trk === id ? ' active' : ''}`;
    card.innerHTML = `
      <div class="card-top">
        <span class="card-name">${t.label}</span>
        <span class="badge ${t.difficulty}">${t.difficulty}</span>
      </div>
      <div class="card-desc">${t.subtitle}</div>
      <div class="stat-line"><span>Curves</span><div class="stat-bar"><i style="width:${t.curveRating * 20}%"></i></div></div>
      <div class="stat-line"><span>Hills</span><div class="stat-bar"><i style="width:${t.elevRating * 20}%"></i></div></div>
      <div style="font-size:11px;margin-top:8px;opacity:0.85;display:flex;justify-content:space-between;">
        <span>Best: <b>${bestStr}</b></span>
        <span>Tip: ${t.recommendedWx}</span>
      </div>
    `;
    card.onclick = () => {
      trk = id;
      renderMapCards();
      renderRecords();
      // Auto-select track recommended weather if clicking card
      wxIndex = WX_ORDER.indexOf(t.recommendedWx);
      wxSelect.value = t.recommendedWx;
      syncHubPills();
    };
    mapCardsEl.appendChild(card);
  });
}

function renderCarCards(): void {
  carCardsEl.innerHTML = '';
  (Object.keys(CAR_SPECS) as CarId[]).forEach((id) => {
    const c = CAR_SPECS[id];
    const card = document.createElement('div');
    card.className = `select-card${carId === id ? ' active' : ''}`;
    card.innerHTML = `
      <div class="card-top">
        <span class="card-name">${c.name}</span>
      </div>
      <div class="card-desc">${c.tagline}</div>
      <div class="stat-line"><span>Speed</span><div class="stat-bar"><i style="width:${c.speedStat * 10}%"></i></div></div>
      <div class="stat-line"><span>Grip</span><div class="stat-bar"><i style="width:${c.gripStat * 10}%"></i></div></div>
      <div class="stat-line"><span>Nitro</span><div class="stat-bar"><i style="width:${c.nitroStat * 10}%"></i></div></div>
    `;
    card.onclick = () => {
      carId = id;
      if (id === 'raijin') {
        paintHex = CAR_SPECS.raijin.defaultPaint;
        try {
          localStorage.setItem('od-paint', paintHex);
        } catch {
          // ignore
        }
      }
      try {
        localStorage.setItem('od-car', carId);
      } catch {
        // ignore
      }
      rebuildPlayerCar();
      renderCarCards();
    };
    carCardsEl.appendChild(card);
  });

  paintSwatchesEl.innerHTML = '';
  PAINT_SWATCHES.forEach((sw) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `swatch${paintHex.toLowerCase() === sw.hex.toLowerCase() ? ' active' : ''}`;
    btn.style.background = sw.hex;
    btn.title = sw.name;
    btn.onclick = () => {
      paintHex = sw.hex;
      try {
        localStorage.setItem('od-paint', paintHex);
      } catch {
        // ignore
      }
      if (carId === 'raijin' && raijinProto) {
        playerCar.setPaint(paintHex);
      } else {
        rebuildPlayerCar();
      }
      renderCarCards();
    };
    paintSwatchesEl.appendChild(btn);
  });
}

function renderRecords(): void {
  const modeLabel = RACE_MODES[raceModeId].label;
  recordsHeadEl.textContent = `${TRACKS[trk].label} · ${modeLabel} — Top 5 Local Times`;
  const rows = loadLeaderboard(trk, raceModeId);
  if (rows.length === 0) {
    recordsListEl.innerHTML = `<div style="opacity:0.75;padding:14px;text-align:center;">No times recorded yet. Finish a race to claim #1 and unlock your Ghost Car!</div>`;
    return;
  }
  recordsListEl.innerHTML = rows
    .map(
      (r, i) => `
      <div class="rec-row">
        <b>#${i + 1}</b>
        <b>${r.time.toFixed(1)}s</b>
        <span>${r.score.toLocaleString()} pts</span>
        <span>${r.carName}</span>
        <span>${r.maxSpeedMph} mph</span>
      </div>`
    )
    .join('');
}

function syncToneMapUniforms(): void {
  const modeIndex = toneMapMode === 'agx' ? 1 : toneMapMode === 'uncharted2' ? 2 : 0;
  gradePass.uniforms.uToneMap.value = modeIndex;
  gradePass.uniforms.uExposure.value = exposure;
}
syncToneMapUniforms();

const hubExpEl = byId<HTMLInputElement>('hub-exp');
const hubExpValEl = byId('hub-exp-val');
const hubBloomEl = byId<HTMLInputElement>('hub-bloom');
const hubBloomValEl = byId('hub-bloom-val');

function syncHubPills(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-hub-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.hubMode === raceModeId);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-hub-wx]').forEach((b) => {
    b.classList.toggle('active', b.dataset.hubWx === WX_ORDER[wxIndex]);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-hub-qual]').forEach((b) => {
    b.classList.toggle('active', b.dataset.hubQual === quality);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-hub-tm]').forEach((b) => {
    b.classList.toggle('active', b.dataset.hubTm === toneMapMode);
  });
  hubExpEl.value = String(exposure);
  hubExpValEl.textContent = exposure.toFixed(2);
  hubBloomEl.value = String(bloomScale);
  hubBloomValEl.textContent = bloomScale.toFixed(2);
}

document.querySelectorAll<HTMLButtonElement>('[data-hub-tm]').forEach((b) => {
  b.onclick = () => {
    toneMapMode = b.dataset.hubTm as ToneMapMode;
    try {
      localStorage.setItem('od-tm', toneMapMode);
    } catch {
      // ignore
    }
    syncToneMapUniforms();
    syncHubPills();
    draw();
  };
});

hubExpEl.oninput = () => {
  exposure = Number(hubExpEl.value);
  hubExpValEl.textContent = exposure.toFixed(2);
  try {
    localStorage.setItem('od-exp', String(exposure));
  } catch {
    // ignore
  }
  syncToneMapUniforms();
  draw();
};

hubBloomEl.oninput = () => {
  bloomScale = Number(hubBloomEl.value);
  hubBloomValEl.textContent = bloomScale.toFixed(2);
  try {
    localStorage.setItem('od-bloom', String(bloomScale));
  } catch {
    // ignore
  }
  draw();
};

function openHub(tab: 'maps' | 'garage' | 'records' = 'maps'): void {
  setPlaying(false);
  renderMapCards();
  renderCarCards();
  renderRecords();
  syncHubPills();
  document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.querySelectorAll<HTMLElement>('.tab-panel').forEach((p) => {
    p.hidden = p.id !== `tab-${tab}`;
  });
  hubBackdrop.hidden = false;
}

function closeHubAndApply(): void {
  hubBackdrop.hidden = true;
  modeSelect.value = raceModeId;
  trkSelect.value = trk;
  wxSelect.value = WX_ORDER[wxIndex];
  coastalWorld.rebuildGates(RACE_MODES[raceModeId]);
  canyonWorld.rebuildGates(RACE_MODES[raceModeId]);
  mountainWorld.rebuildGates(RACE_MODES[raceModeId]);
  cw = 0; // trigger resize for quality change
  handleResize();
  switchTrackInstant(trk);
}

menuOpenBtn.onclick = () => openHub('maps');
finishMapsBtn.onclick = () => {
  finishCardEl.hidden = true;
  openHub('maps');
};
hubCloseBtn.onclick = () => {
  hubBackdrop.hidden = true;
  setPlaying(true);
};
hubRaceBtn.onclick = closeHubAndApply;

document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
  btn.onclick = () => {
    const tab = btn.dataset.tab as 'maps' | 'garage' | 'records';
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll<HTMLElement>('.tab-panel').forEach((p) => {
      p.hidden = p.id !== `tab-${tab}`;
    });
    if (tab === 'records') renderRecords();
  };
});

document.querySelectorAll<HTMLButtonElement>('[data-hub-mode]').forEach((b) => {
  b.onclick = () => {
    raceModeId = b.dataset.hubMode === 'laps' ? 'laps' : 'sprint';
    try {
      localStorage.setItem('od-mode', raceModeId);
    } catch {
      // ignore
    }
    syncHubPills();
    renderMapCards();
    renderRecords();
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-hub-wx]').forEach((b) => {
  b.onclick = () => {
    wxIndex = Math.max(0, WX_ORDER.indexOf(b.dataset.hubWx as WeatherMode));
    try {
      localStorage.setItem('od-wx', WX_ORDER[wxIndex]);
    } catch {
      // ignore
    }
    syncHubPills();
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-hub-qual]').forEach((b) => {
  b.onclick = () => {
    quality = b.dataset.hubQual as QualityLevel;
    try {
      localStorage.setItem('od-qual', quality);
    } catch {
      // ignore
    }
    syncHubPills();
    handleResize();
    cw = 0;
  };
});

playBtn.onclick = () => setPlaying(!playing);
seekEl.oninput = (e) => {
  setPlaying(false);
  finishCardEl.hidden = true;
  seek(Number((e.target as HTMLInputElement).value));
};
resetBtn.onclick = restartRace;
finishRetryBtn.onclick = restartRace;
finishSwitchBtn.onclick = () => {
  raceModeId = raceModeId === 'sprint' ? 'laps' : 'sprint';
  modeSelect.value = raceModeId;
  try {
    localStorage.setItem('od-mode', raceModeId);
  } catch {
    // ignore
  }
  refreshBest();
  coastalWorld.rebuildGates(RACE_MODES[raceModeId]);
  canyonWorld.rebuildGates(RACE_MODES[raceModeId]);
  mountainWorld.rebuildGates(RACE_MODES[raceModeId]);
  restartRace();
};

modeSelect.value = raceModeId;
modeSelect.onchange = () => {
  raceModeId = modeSelect.value === 'laps' ? 'laps' : 'sprint';
  try {
    localStorage.setItem('od-mode', raceModeId);
  } catch {
    // ignore
  }
  refreshBest();
  coastalWorld.rebuildGates(RACE_MODES[raceModeId]);
  canyonWorld.rebuildGates(RACE_MODES[raceModeId]);
  mountainWorld.rebuildGates(RACE_MODES[raceModeId]);
  restartRace();
  modeSelect.blur();
};

// Instant track switching — NO page reload!
trkSelect.value = trk;
trkSelect.onchange = () => {
  switchTrackInstant(trkSelect.value as TrackId);
  trkSelect.blur();
};

wxSelect.value = WX_ORDER[wxIndex];
wxSelect.onchange = () => {
  wxIndex = Math.max(0, WX_ORDER.indexOf(wxSelect.value as WeatherMode));
  try {
    localStorage.setItem('od-wx', wxSelect.value);
  } catch {
    // ignore
  }
  shownMode = '';
  draw();
  wxSelect.blur();
};

function syncRadioBtn(): void {
  const on = audio.isRadioEnabled();
  radioBtn.textContent = on ? 'Radio On' : 'Radio Off';
  radioBtn.classList.toggle('active', on);
}
syncRadioBtn();

function toggleAudioMute(): void {
  audio.unlock();
  const muted = audio.toggleMute();
  muteBtn.textContent = muted ? 'Muted' : 'Sound On';
}

function toggleRadio(): void {
  audio.unlock();
  const on = audio.toggleRadio();
  try {
    localStorage.setItem('od-radio', on ? '1' : '0');
  } catch {
    // ignore
  }
  syncRadioBtn();
}

muteBtn.onclick = toggleAudioMute;
radioBtn.onclick = toggleRadio;

// Driving inputs
function applyInput(next: number): void {
  if (next && !held) {
    audio.unlock();
    if (!driven) {
      rec = [];
      currentGhostRun = [];
      lastGhostSampleIdx = -1;
      driven = true;
      finishShown = false;
      finishCardEl.hidden = true;
      st = createFreshState();
      time = 0;
    } else {
      simTo(time);
      rec.length = st.i;
    }
    setPlaying(true);
  }
  held = next;
}

const press = (bit: number, on: boolean) => applyInput(on ? held | bit : held & ~bit);

const keyMap: Record<string, number> = {
  ArrowLeft: 1,
  a: 1,
  A: 1,
  ArrowRight: 2,
  d: 2,
  D: 2,
  ArrowUp: 4,
  w: 4,
  W: 4,
  ArrowDown: 8,
  s: 8,
  S: 8,
  Shift: 16,
  n: 16,
  N: 16,
};

window.addEventListener('keydown', (e) => {
  if (keyMap[e.key] && hubBackdrop.hidden) {
    e.preventDefault();
    if (!e.repeat) press(keyMap[e.key], true);
  } else if (e.key === ' ' && hubBackdrop.hidden) {
    e.preventDefault();
    setPlaying(!playing);
  } else if (e.key === 'Escape' && !hubBackdrop.hidden) {
    hubBackdrop.hidden = true;
    setPlaying(true);
  } else if ((e.key === 'm' || e.key === 'M') && !e.repeat) {
    toggleAudioMute();
  } else if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
    toggleRadio();
  }
});
window.addEventListener('keyup', (e) => {
  if (keyMap[e.key]) press(keyMap[e.key], false);
});

document.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((btn) => {
  const bit = Number(btn.dataset.k);
  btn.onpointerdown = (e) => {
    btn.setPointerCapture(e.pointerId);
    btn.classList.add('active');
    press(bit, true);
  };
  const release = () => {
    btn.classList.remove('active');
    press(bit, false);
  };
  btn.onpointerup = btn.onpointercancel = release;
});

{
  const pad = byId('stick');
  const knob = pad.firstElementChild as HTMLElement;
  let activeId: number | null = null;
  const move = (e: PointerEvent) => {
    const r = pad.getBoundingClientRect();
    const R = r.width / 2;
    let x = (e.clientX - r.left - R) / R;
    let y = (e.clientY - r.top - R) / R;
    const len = Math.max(1, Math.hypot(x, y));
    x /= len;
    y /= len;
    knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
    const q = Math.abs(x) < 0.12 ? 0 : Math.round(x * 10);
    applyInput((held & 31) | (q ? (q + 16) << 5 : 0));
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId !== activeId) return;
    activeId = null;
    knob.style.transform = '';
    applyInput(held & 31);
  };
  pad.onpointerdown = (e) => {
    activeId = e.pointerId;
    pad.setPointerCapture(activeId);
    move(e);
  };
  pad.onpointermove = (e) => {
    if (e.pointerId === activeId) move(e);
  };
  pad.onpointerup = pad.onpointercancel = end;
}

// Corner Export .GLB menu
const exportToggle = byId<HTMLButtonElement>('export-toggle');
const exportMenu = byId<HTMLDivElement>('export-menu');
exportToggle.onclick = () => {
  exportMenu.hidden = !exportMenu.hidden;
};
document.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((btn) => {
  btn.onclick = async () => {
    const target = btn.dataset.export as ExportTarget;
    const orig = exportToggle.textContent;
    exportToggle.textContent = 'Exporting...';
    try {
      const filename = await exportProceduralGLB(target);
      msgEl.textContent = `Downloaded ${filename}`;
      setTimeout(() => {
        if (msgEl.textContent === `Downloaded ${filename}`) msgEl.textContent = '';
      }, 2200);
    } catch (err) {
      console.error('GLB export failed', err);
      msgEl.textContent = 'GLB export failed';
    } finally {
      exportToggle.textContent = orig;
      exportMenu.hidden = true;
    }
  };
});

window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', () => audio.unlock(), { once: true });

// Main loop
let lastNow: number | null = null;
function loop(now: number): void {
  const dt = lastNow === null ? 0 : Math.min((now - lastNow) / 1000, 0.1);
  lastNow = now;
  if (playing) {
    // Brief hit-stop micro-freeze on heavy impacts for arcade crunch!
    const timeScale = st.hitStopTimer > 0 ? 0.18 : 1.0;
    if (st.hitStopTimer > 0) st.hitStopTimer = Math.max(0, st.hitStopTimer - dt);
    const next = Math.min(MAX_TIME, time + dt * timeScale);
    const targetStep = Math.floor(next / DT + 1e-6);
    if (held) {
      for (let i = st.i; i < targetStep; i++) rec[i] = held;
    }
    time = next;
    simTo(time);
    if (time >= MAX_TIME) setPlaying(false);
  }
  gpuSparks.update(time);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
