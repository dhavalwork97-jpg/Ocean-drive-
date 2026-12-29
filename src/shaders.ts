import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { TrackParams, WeatherMode } from './types';
import { WX_ORDER } from './config';

/**
 * Shared dynamic uniforms so switching tracks updates road curvature,
 * vertical elevation, and corner banking INSTANTLY with zero page reload.
 */
export const trackCurveUniforms = {
  uAmpA: { value: 60 },
  uFreqA: { value: 0.007 },
  uAmpB: { value: 8 },
  uFreqB: { value: 0.019 },
  uElevA: { value: 1.8 },
  uElevFreq: { value: 0.006 },
  uBank: { value: 0.025 },
};

export function setTrackCurveUniforms(track: TrackParams): void {
  trackCurveUniforms.uAmpA.value = track.ampA;
  trackCurveUniforms.uFreqA.value = track.freqA;
  trackCurveUniforms.uAmpB.value = track.ampB;
  trackCurveUniforms.uFreqB.value = track.freqB;
  trackCurveUniforms.uElevA.value = track.elevA;
  trackCurveUniforms.uElevFreq.value = track.elevFreq;
  trackCurveUniforms.uBank.value = track.bank;
}

/**
 * Patches Three.js `project_vertex` chunk with dynamic uniforms so every mesh
 * curves horizontally, rolls over elevation hills, and subtly banks in turns.
 */
export function patchRoadCurvature(track: TrackParams): void {
  setTrackCurveUniforms(track);

  THREE.ShaderChunk.common =
    `
uniform float uAmpA, uFreqA, uAmpB, uFreqB, uElevA, uElevFreq, uBank;
` + THREE.ShaderChunk.common;

  THREE.ShaderChunk.project_vertex = `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelMatrix * mvPosition;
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
mvPosition = viewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;
}

function attachTrackUniforms(shader: THREE.WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, trackCurveUniforms);
}

/**
 * Makes static scenery sample its material textures using world-space meters
 * and binds dynamic track curve uniforms.
 */
export function applyWorldUV(material: THREE.MeshStandardMaterial, tile: number): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    attachTrackUniforms(shader);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
#include <uv_vertex>
vec4 wp = vec4(position, 1.0);
vec3 wn = normal;
#ifdef USE_INSTANCING
  mat3 im = mat3(instanceMatrix);
  wn = im * (normal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])));
  wp = instanceMatrix * wp;
#endif
wp = modelMatrix * wp;
vec3 an = abs(normalize(wn));
vec2 worldUv = (an.y > an.x && an.y > an.z ? wp.xz : an.x > an.z ? vec2(-wp.z, wp.y) : wp.xy) / ${tile.toFixed(2)};
#ifdef USE_UV
  vUv = worldUv;
#endif
#ifdef USE_MAP
  vMapUv = worldUv;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = worldUv;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = worldUv;
#endif
`
    );
  };
  material.customProgramCacheKey = () => `world-uv-dyn-${tile}`;
  return material;
}

export const envTimeUniforms = {
  uWindTime: { value: 0 },
  uWindAmp: { value: 1.0 },
};

/**
 * Ensures any MeshStandardMaterial receives dynamic track curve uniforms
 * (Three.js only injects declared uniforms into the material's program).
 */
export function bindTrackUniforms(material: THREE.Material): void {
  if (!(material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial)) {
    return;
  }
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${prevKey}|trk-u`;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    attachTrackUniforms(shader);
  };
}

/**
 * Adds GPU wind-reactive vertex sway to instanced foliage (palm fronds/crowns)
 * or roadside fluttering flags & banners without CPU matrix updates.
 */
export function applyWindSway(
  material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial,
  opts: { mode: 'tree' | 'flag'; heightMin?: number; amp?: number; freq?: number }
): void {
  const heightMin = opts.heightMin ?? 2.2;
  const amp = opts.amp ?? (opts.mode === 'flag' ? 0.24 : 0.34);
  const freq = opts.freq ?? (opts.mode === 'flag' ? 5.2 : 1.75);
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${prevKey}|wind-${opts.mode}-${heightMin.toFixed(1)}-${amp.toFixed(2)}`;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    attachTrackUniforms(shader);
    Object.assign(shader.uniforms, envTimeUniforms);
    shader.vertexShader =
      `uniform float uWindTime, uWindAmp;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        opts.mode === 'flag'
          ? `
#include <begin_vertex>
float wPhase = 0.0;
#ifdef USE_INSTANCING
  wPhase = instanceMatrix[3].z * 0.23 + instanceMatrix[3].x * 0.41;
#endif
float fPin = clamp(uv.x, 0.0, 1.0);
float wave1 = sin(uWindTime * ${freq.toFixed(2)} - fPin * 4.5 + wPhase);
float wave2 = cos(uWindTime * ${(freq * 1.65).toFixed(2)} - fPin * 7.2 + uv.y * 2.1 + wPhase * 0.7);
transformed.z += (wave1 * 0.72 + wave2 * 0.28) * ${amp.toFixed(3)} * uWindAmp * fPin * fPin;
transformed.y += wave2 * ${(amp * 0.16).toFixed(3)} * uWindAmp * fPin;
`
          : `
#include <begin_vertex>
float wPhase = 0.0;
#ifdef USE_INSTANCING
  wPhase = instanceMatrix[3].z * 0.17 + instanceMatrix[3].x * 0.31;
#endif
float hWeight = smoothstep(${heightMin.toFixed(2)}, ${(heightMin + 5.8).toFixed(2)}, transformed.y);
float gust = sin(uWindTime * ${freq.toFixed(2)} + wPhase) + 0.42 * sin(uWindTime * ${(freq * 2.3).toFixed(2)} + transformed.x * 0.65 + wPhase * 1.3);
transformed.x += gust * ${amp.toFixed(3)} * uWindAmp * hWeight;
transformed.z += cos(uWindTime * ${(freq * 1.18).toFixed(2)} + wPhase * 0.8) * ${(amp * 0.55).toFixed(3)} * uWindAmp * hWeight;
`
      );
  };
}

export interface WetRoadUniforms {
  tRef: { value: THREE.Texture };
  uMat: { value: THREE.Matrix4 };
  uTime: { value: number };
  uWet: { value: number };
}

export function applyWetRoadShader(
  material: THREE.MeshStandardMaterial,
  _tile: number,
  uniforms: WetRoadUniforms
): void {
  material.customProgramCacheKey = () => 'wetroad-tex-v2';
  material.onBeforeCompile = (shader) => {
    attachTrackUniforms(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'varying vec3 vRoadW;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vRoadW = (modelMatrix * vec4(position, 1.0)).xyz;
vRoadW.x += bx;
vRoadW.y += by;`
      );

    shader.fragmentShader =
      `varying vec3 vRoadW;
uniform sampler2D tRef;
uniform mat4 uMat;
uniform float uTime, uWet;
float odHs(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float odVn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(odHs(i), odHs(i+vec2(1,0)), f.x), mix(odHs(i+vec2(0,1)), odHs(i+1.0), f.x), f.y); }
` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
float pud = smoothstep(0.50, 0.62, odVn(vRoadW.xz * vec2(0.28, 0.13)) * 0.75 + odVn(vRoadW.xz * 0.9) * 0.25);
pud *= uWet;
diffuseColor.rgb *= mix(1.0, mix(0.65, 0.34, pud), uWet);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.06, pud);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
normal = normalize(mix(normal, nonPerturbedNormal, pud * 0.94));`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `
vec2 q = vRoadW.xz * 3.0;
float tt = uTime;
vec2 rip = vec2(
  odVn(q + vec2(tt*1.3, tt*0.7)) - odVn(q*1.7 - vec2(tt*0.9, -tt*1.1)),
  odVn(q*1.3 + vec2(-tt*0.8, tt*1.5)) - odVn(q*2.1 + vec2(tt, tt*0.4))
);
vec2 cell = floor(vRoadW.xz * 2.5), o = fract(vRoadW.xz * 2.5) - 0.5;
float age = fract(tt * 1.3 + odHs(cell)), rr = length(o);
rip += o / (rr + 0.01) * sin((rr - age*0.5)*60.0) * (1.0 - smoothstep(0.0, 0.05, abs(rr - age*0.5))) * (1.0 - age) * pud * 1.35;
vec4 rp = uMat * vec4(vRoadW, 1.0);
vec2 ruv = clamp(rp.xy / max(rp.w, 0.001) + rip * mix(0.003, 0.014, pud) / (1.0 + length(cameraPosition - vRoadW) * 0.04), 0.001, 0.999);
float blurV = mix(0.014, 0.0032, pud);
float blurH = mix(0.0022, 0.0008, pud);
vec3 refCol = vec3(0.0);
float sum = 0.0;
for (int i = -5; i <= 5; i++) {
  float fi = float(i);
  float w = 6.0 - abs(fi);
  vec2 uvTap = clamp(ruv + vec2(sin(fi * 1.7) * blurH, fi * blurV), 0.001, 0.999);
  refCol += texture2D(tRef, uvTap).rgb * w;
  sum += w;
}
float ndotv = clamp(normalize(cameraPosition - vRoadW).y, 0.0, 1.0);
float fresnel = 0.06 + 0.94 * pow(1.0 - ndotv, 4.0);
float drySheen = fresnel * 0.12;
float wetMix = mix(drySheen, mix(0.08 + 0.42 * fresnel, 0.16 + 0.74 * fresnel, pud), uWet);
gl_FragColor.rgb = mix(gl_FragColor.rgb, refCol / sum, clamp(wetMix, 0.0, 0.85));
#include <tonemapping_fragment>`
        );
  };
}

export interface SkySystem {
  dome: THREE.Mesh;
  setMode: (mode: WeatherMode, scene: THREE.Scene) => void;
  update: (time: number) => void;
}

export function createSkySystem(renderer: THREE.WebGLRenderer): SkySystem {
  const uniforms = { uM: { value: 0 }, uSunK: { value: 1 }, uTime: { value: 0 } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
varying vec3 vD;
void main() {
  vD = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
varying vec3 vD;
uniform float uM, uSunK, uTime;
float hs(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+1.0), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vn(p); p *= 2.03; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vD), c;
  float h = max(d.y, 0.0);
  vec2 uv = d.xz / (h + 0.14);
  vec2 driftA = vec2(uTime * 0.024, uTime * 0.011);
  vec2 driftB = vec2(-uTime * 0.012, uTime * 0.018);
  float sun = max(dot(d, normalize(vec3(-0.25, 0.30, -1.0))), 0.0);
  if (uM < 0.5) {
    c = mix(vec3(0.68, 0.84, 0.96), vec3(0.08, 0.28, 0.72), pow(h, 0.55));
    c += uSunK * (vec3(18.0, 14.0, 9.0) * smoothstep(0.9993, 0.9998, sun) + vec3(1.0, 0.72, 0.40) * pow(sun, 110.0));
    float cl1 = smoothstep(0.50, 0.78, fbm(uv * 1.25 + driftA));
    float cl2 = smoothstep(0.58, 0.84, fbm(uv * 2.1 + driftB)) * 0.42;
    float cl = clamp(cl1 + cl2, 0.0, 1.0) * smoothstep(0.0, 0.15, h) * 0.82;
    vec3 cloudCol = mix(vec3(0.96, 0.95, 0.98), vec3(1.0, 0.92, 0.84), pow(sun, 4.0) * 0.65);
    c = mix(c, cloudCol, cl);
  } else if (uM < 1.5) {
    float n = fbm(uv * 1.1 + driftA * 1.65) * 0.72 + fbm(uv * 2.2 + driftB * 1.4) * 0.28;
    c = mix(vec3(0.32, 0.37, 0.42), vec3(0.11, 0.14, 0.18), pow(h, 0.42)) * (0.58 + n * n * 1.6);
  } else if (uM > 2.5) {
    vec3 sd = normalize(vec3(-0.22, 0.09, -1.0));
    float s = max(dot(d, sd), 0.0);
    c = mix(vec3(1.0, 0.50, 0.26), vec3(0.62, 0.27, 0.45), smoothstep(0.0, 0.25, h));
    c = mix(c, vec3(0.10, 0.11, 0.32), smoothstep(0.2, 0.75, h));
    c += uSunK * (vec3(9.0, 4.5, 1.6) * smoothstep(0.9988, 0.9995, s) + vec3(0.8, 0.32, 0.08) * pow(s, 40.0));
    float cl = smoothstep(0.52, 0.82, fbm(uv * vec2(0.7, 2.0) + driftA)) * smoothstep(0.02, 0.18, h);
    c = mix(c, mix(vec3(0.45, 0.18, 0.34), vec3(1.0, 0.55, 0.36), pow(s, 3.0)), cl * 0.75);
  } else {
    c = mix(vec3(0.025, 0.032, 0.075), vec3(0.004, 0.006, 0.018), pow(h, 0.5));
    float cl = smoothstep(0.46, 0.8, fbm(uv * 1.2 + driftA * 0.9));
    c += (step(0.9955, hs(floor(uv * 220.0))) * 0.95 + uSunK * (vec3(4.5, 5.0, 6.2) * smoothstep(0.9994, 0.9998, sun) + vec3(0.09, 0.12, 0.22) * pow(sun, 180.0))) * (1.0 - cl) * step(0.02, h);
    c += cl * vec3(0.024, 0.026, 0.052);
    c += vec3(0.16, 0.05, 0.20) * exp(-h * 11.0);
  }
  if (d.y < 0.0) c = mix(c, c * 0.3, min(1.0, -d.y * 6.0));
  gl_FragColor = vec4(c, 1.0);
}`,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  dome.onBeforeRender = (_rn, _sc, camera) => {
    dome.position.copy(camera.position);
    dome.updateMatrixWorld();
  };

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envBall = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), skyMat);
  envScene.add(envBall);
  const envMaps: Record<WeatherMode, THREE.Texture> = {} as Record<WeatherMode, THREE.Texture>;

  uniforms.uSunK.value = 0.25;
  WX_ORDER.forEach((mode, idx) => {
    uniforms.uM.value = idx;
    envMaps[mode] = pmrem.fromScene(envScene, 0.02).texture;
  });
  uniforms.uSunK.value = 1.0;
  pmrem.dispose();

  return {
    dome,
    setMode(mode: WeatherMode, scene: THREE.Scene) {
      uniforms.uM.value = WX_ORDER.indexOf(mode);
      scene.environment = envMaps[mode];
    },
    update(time: number) {
      uniforms.uTime.value = time;
    },
  };
}

export function createFogPass(sceneRT: THREE.WebGLRenderTarget): ShaderPass {
  const pass = new ShaderPass({
    uniforms: {
      tScene: { value: null },
      tDepth: { value: null },
      uInv: { value: new THREE.Matrix4() },
      uWorld: { value: new THREE.Matrix4() },
      uH0: { value: new THREE.Vector3() },
      uH1: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uAsp: { value: 1 },
      uHaze: { value: new THREE.Vector3() },
      uDen: { value: 0.009 },
      uGlow: { value: 0 },
      uRain: { value: 0 },
      uSpeed: { value: 0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
varying vec2 vUv;
uniform sampler2D tScene, tDepth;
uniform mat4 uInv, uWorld;
uniform vec3 uH0, uH1, uDir, uHaze;
uniform float uTime, uAsp, uDen, uGlow, uRain, uSpeed;
float hs(float n){ return fract(sin(n * 91.345) * 4753.21); }
float headBeam(vec3 p, vec3 o){
  vec3 v = p - o; float l = length(v);
  return smoothstep(0.945, 0.996, dot(v / max(l, 0.001), uDir)) * exp(-l * 0.055) * smoothstep(0.0, 1.4, l);
}
float rainStreak(float n, float speed, float len){
  vec2 u = vec2(vUv.x * uAsp + vUv.y * 0.1, vUv.y);
  float c = floor(u.x * n);
  float y = fract(u.y * 1.6 + uTime * speed * (0.8 + 0.4 * hs(c)) + hs(c + 7.0));
  return step(0.5, hs(c + 3.0)) * (1.0 - smoothstep(0.02, 0.09, abs(fract(u.x * n) - 0.5))) * smoothstep(0.0, len * 0.5, y) * (1.0 - smoothstep(len * 0.5, len, y));
}
void main(){
  vec3 col = texture2D(tScene, vUv).rgb;
  float z = texture2D(tDepth, vUv).x;
  vec4 v = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 ray = v.xyz / v.w; ray /= -ray.z;
  float viewD = (0.1 * 600.0) / (600.0 - z * (600.0 - 0.1));
  vec3 ro = uWorld[3].xyz, w = mat3(uWorld) * ray, rd = normalize(w);
  float dist = viewD * length(w);
  float f = 1.0 - exp(-max(dist - 10.0, 0.0) * uDen);
  if (z > 0.99999) f = exp(-max(rd.y, 0.0) * 14.0) * min(1.0, uDen * 65.0);
  float a = max(dot(rd, normalize(vec3(0.0, 0.02, -1.0))), 0.0);
  vec3 glow = vec3(1.0, 0.46, 0.18) * (pow(a, 700.0) * 1.1 + pow(a, 50.0) * 0.25 + pow(a, 8.0) * 0.05);
  col = mix(col, uHaze, f) + uGlow * glow * smoothstep(50.0, 280.0, dist);
  float far = min(dist, 80.0);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float sh = 0.0;
  for (int i = 0; i < 24; i++) {
    float k = (float(i) + j) / 24.0;
    float t = far * k * k;
    float ds = far * 2.0 * k / 24.0;
    vec3 p = ro + rd * t;
    sh += (headBeam(p, uH0) + headBeam(p, uH1)) * ds;
  }
  col += uGlow * vec3(0.68, 0.82, 1.0) * sh * 0.04;
  float r = rainStreak(70.0, 1.7, 0.16) + rainStreak(130.0, 1.3, 0.10) * 0.6;
  col += uRain * r * (vec3(0.035, 0.045, 0.07) + col * 0.35);
  // Radial anime-style speed lines during Nitro / high speed
  if (uSpeed > 0.01) {
    vec2 sp = vUv - 0.5;
    float ang = atan(sp.y, sp.x);
    float rad = length(sp);
    float streak = step(0.92, hs(floor(ang * 42.0) + floor(uTime * 18.0)));
    float mask = smoothstep(0.28, 0.65, rad) * uSpeed;
    col += vec3(0.45, 0.92, 1.0) * streak * mask * 0.28;
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  });
  // Assign after construction so ShaderPass doesn't clone render-target textures
  pass.uniforms.tScene.value = sceneRT.texture;
  pass.uniforms.tDepth.value = sceneRT.depthTexture;
  return pass;
}

export function createGradePass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uToneMap: { value: 0 }, // 0 = ACES Filmic, 1 = AgX, 2 = Uncharted 2
      uExposure: { value: 1.05 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uTime;
uniform int uToneMap;
uniform float uExposure;

// --- 1. ACES Filmic (Stephen Hill RRT + ODT fit) ---
const mat3 ACES_IN = mat3(
  0.59719, 0.07600, 0.02840,
  0.35458, 0.90834, 0.13383,
  0.04823, 0.01566, 0.83777
);
const mat3 ACES_OUT = mat3(
   1.60475, -0.10208, -0.00327,
  -0.53108,  1.10813, -0.07276,
  -0.07367, -0.00605,  1.07602
);
vec3 rrtAndOdtFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 toneMapACESFilmic(vec3 color) {
  color = ACES_IN * color;
  color = rrtAndOdtFit(color);
  return clamp(ACES_OUT * color, 0.0, 1.0);
}

// --- 2. AgX Filmic (Troy Sobotka / Blender 4 sigmoid approximation) ---
vec3 agxDefaultContrastApprox(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return + 15.5 * x4 * x2
         - 40.14 * x4 * x
         + 31.96 * x4
         - 6.868 * x2 * x
         + 0.4298 * x2
         + 0.1191 * x
         - 0.00232;
}
vec3 toneMapAgX(vec3 color) {
  const mat3 AGX_IN = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 AGX_OUT = mat3(
     1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  const float minEv = -12.47393;
  const float maxEv = 4.026069;
  color = AGX_IN * color;
  color = max(color, 1e-10);
  color = log2(color);
  color = clamp((color - minEv) / (maxEv - minEv), 0.0, 1.0);
  color = agxDefaultContrastApprox(color);
  color = AGX_OUT * color;
  return clamp(pow(max(color, 0.0), vec3(2.2)), 0.0, 1.0);
}

// --- 3. Uncharted 2 Filmic (John Hable) ---
vec3 hablePartial(vec3 x) {
  const float A = 0.15, B = 0.50, C = 0.10, D = 0.20, E = 0.02, F = 0.30;
  return ((x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F)) - E / F;
}
vec3 toneMapUncharted2(vec3 color) {
  float exposureBias = 2.0;
  vec3 curr = hablePartial(color * exposureBias);
  vec3 whiteScale = vec3(1.0) / hablePartial(vec3(11.2));
  return clamp(curr * whiteScale, 0.0, 1.0);
}

// Exact piecewise linear-to-sRGB transfer
vec3 linearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec3 hdr = max(texture2D(tDiffuse, vUv).rgb, 0.0) * uExposure;

  vec3 c;
  if (uToneMap == 1) {
    c = toneMapAgX(hdr);
  } else if (uToneMap == 2) {
    c = toneMapUncharted2(hdr);
  } else {
    c = toneMapACESFilmic(hdr);
  }

  // Convert linear filmic result to sRGB
  c = linearToSRGB(clamp(c, 0.0, 1.0));

  // Subtle filmic S-curve contrast & split toning
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Cool shadows / warm sunlit highlights
  c += vec3(-0.006, 0.001, 0.016) * (1.0 - smoothstep(0.0, 0.42, l)) * smoothstep(0.0, 0.08, l);
  c *= mix(vec3(1.0), vec3(1.04, 1.01, 0.96), smoothstep(0.45, 0.95, l));

  // Soft cinematic vignette
  vec2 d = vUv - 0.5;
  c *= 1.0 - 0.34 * smoothstep(0.28, 0.80, length(d));

  // Subtle temporal film grain
  float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime * 7.31) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
  c += (n - 0.5) * 0.014 * (0.25 + 0.75 * smoothstep(0.0, 0.3, l));

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`,
  });
}

/**
 * Patches UnrealBloomPass's high-pass extractor for true chromatic selective emissive bloom:
 * - Blends Rec.709 luminance with max(R,G,B) so pure red taillights, blue police bars, and neon glow vividly
 * - Quadratic soft-knee eliminates shimmering on distant highlights and prevents sky washout
 * - Gentle HDR roll-off keeps bloom halos rich & saturated instead of clipping into white blobs
 */
export function configureEmissiveBloom(bloomPass: {
  materialHighPassFilter: THREE.ShaderMaterial;
}): void {
  const mat = bloomPass.materialHighPassFilter;
  mat.uniforms.smoothWidth.value = 0.25;
  mat.fragmentShader = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec3 defaultColor;
uniform float defaultOpacity;
uniform float luminosityThreshold;
uniform float smoothWidth;
varying vec2 vUv;

void main() {
  vec3 c = max(texture2D(tDiffuse, vUv).rgb, vec3(0.0));
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float maxC = max(c.r, max(c.g, c.b));
  // Favor peak channel so saturated red, cyan, pink, and blue emissives bloom accurately
  float br = mix(luma, maxC, 0.72);

  float knee = max(0.05, luminosityThreshold * smoothWidth);
  float soft = clamp(br - luminosityThreshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 0.0001);
  float contrib = max(soft, br - luminosityThreshold) / max(br, 0.0001);
  vec3 extracted = c * clamp(contrib, 0.0, 1.0);

  // Soft HDR compression inside bloom pyramid preserves vivid color saturation
  float extPeak = max(extracted.r, max(extracted.g, extracted.b));
  extracted = extracted / (1.0 + extPeak * 0.14);

  gl_FragColor = vec4(extracted, 1.0);
}`;
  mat.needsUpdate = true;
}

/**
 * Lightweight horizontal anamorphic streak pass for intense emissive emitters
 * (headlights, brake lights, neon skyline strips, police strobes, lighthouse beacon).
 */
export function createAnamorphicFlarePass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uStrength: { value: 0.42 },
      uThreshold: { value: 1.9 },
      uAspect: { value: 1.77 },
      uTint: { value: new THREE.Vector3(0.88, 0.94, 1.12) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uStrength;
uniform float uThreshold;
uniform float uAspect;
uniform vec3 uTint;

vec3 sampleBright(vec2 uv) {
  vec2 cUv = clamp(uv, 0.001, 0.999);
  vec3 c = max(texture2D(tDiffuse, cUv).rgb, vec3(0.0));
  float m = max(c.r, max(c.g, c.b));
  float k = smoothstep(uThreshold, uThreshold + 2.6, m);
  return c * k / (1.0 + m * 0.25);
}

void main() {
  vec3 base = texture2D(tDiffuse, vUv).rgb;
  if (uStrength <= 0.002) {
    gl_FragColor = vec4(base, 1.0);
    return;
  }
  // Tightly-overlapped 41-tap horizontal Gaussian-exp kernel (zero discrete dots!)
  // Uses paired half-pixel bilinear offsets + subtle vertical softening
  vec3 streak = vec3(0.0);
  float wSum = 0.0;
  float aspFix = 1.77 / max(0.8, uAspect);
  float dx = 0.0024 * aspFix;
  float dy = 0.0018;
  for (int i = -20; i <= 20; i++) {
    float fi = float(i);
    float w = exp(-abs(fi) * 0.145);
    float ox = fi * dx;
    // Alternate tiny vertical jitter to soften crisp specular points into silky bands
    float oy = (mod(abs(fi), 2.0) - 0.5) * dy;
    streak += sampleBright(vUv + vec2(ox, oy)) * w;
    wSum += w;
  }
  streak = (streak / max(wSum, 0.001)) * uTint;
  gl_FragColor = vec4(base + streak * uStrength, 1.0);
}`,
  });
}
