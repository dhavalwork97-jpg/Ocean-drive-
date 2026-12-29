import * as THREE from 'three';
import type { CarRig } from '../procedural/car';

// Panel gaps, painted occlusion, bolts and decals, baked once into an atlas.
// Canvas rows: sides (0-512), top (512-768), front/back (768-1024).
let atlas: THREE.CanvasTexture | null = null;
function getAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const gap = (pts: number[]) => {
    const path = () => {
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.stroke();
    };
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.13)'; g.lineWidth = 16; path(); // soft occlusion
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 7; path();
    g.strokeStyle = 'rgba(0,0,0,0.9)'; g.lineWidth = 2.5; path();
  };
  const bolt = (x: number, y: number) => {
    for (const [dx, r, col] of [[1, 6, 'rgba(0,0,0,0.6)'], [0, 4, '#8b8f94'], [-1, 1.5, '#e8eaec']] as const) {
      g.fillStyle = col;
      g.beginPath(); g.arc(x + dx, y + dx, r, 0, Math.PI * 2); g.fill();
    }
  };
  // Sides: fender, door and quarter seams, sill, fuel flap
  for (const x of [330, 640, 830]) gap([x, 120, x - 14, 430]);
  gap([40, 405, 984, 405]);
  gap([60, 190, 960, 175]);
  gap([745, 205, 800, 205, 800, 255, 745, 255, 745, 205]);
  for (let x = 90; x < 980; x += 110) bolt(x, 428);
  for (const x of [348, 618]) for (const y of [215, 350]) bolt(x, y);
  // Decals (invented, so no real brands)
  g.fillStyle = 'rgba(235,230,215,0.92)';
  g.beginPath(); g.arc(485, 285, 62, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1b1d22';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 76px sans-serif'; g.fillText('27', 485, 290);
  g.fillStyle = 'rgba(255,190,40,0.9)';
  g.font = 'italic bold 34px sans-serif'; g.fillText('HORIZON OIL', 690, 340);
  // Scuff the decals
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 260; i++) g.fillRect(420 + Math.random() * 370, 220 + Math.random() * 140, 1 + Math.random() * 7, 1 + Math.random() * 2);
  g.globalCompositeOperation = 'source-over';
  // Top: hood and trunk shut lines
  gap([70, 545, 340, 560, 340, 720, 70, 735]);
  gap([780, 555, 950, 550, 950, 730, 780, 725, 780, 555]);
  for (const x of [95, 315]) for (const y of [575, 705]) bolt(x, y);
  // Ends: bumper seam and fasteners
  gap([40, 920, 984, 920]);
  for (const x of [120, 300, 724, 904]) bolt(x, 945);
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

const VERT_HEAD = `
attribute vec3 aPos, aNrm, aBox, aHalf;
attribute vec2 aWheel;
varying vec3 vPos, vNrm, vBox, vHalf;
varying vec2 vWheel;
`;

const FRAG_HEAD = `
uniform sampler2D uWear;
varying vec3 vPos, vNrm, vBox, vHalf;
varying vec2 vWheel;
float wHash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float wNoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(wHash(i),wHash(i+vec3(1,0,0)),f.x), mix(wHash(i+vec3(0,1,0)),wHash(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(wHash(i+vec3(0,0,1)),wHash(i+vec3(1,0,1)),f.x), mix(wHash(i+vec3(0,1,1)),wHash(i+vec3(1,1,1)),f.x), f.y), f.z);
}
`;

const FRAG_BODY = `
float wRough = 0.0;
if (dot(vHalf, vec3(1.0)) > 0.001) {
  vec3 an = abs(vNrm);
  bool side = an.x > an.y && an.x > an.z;
  vec2 uv = side ? vec2(vNrm.x > 0.0 ? 1.0 - vPos.z : vPos.z, 0.5 + vPos.y * 0.5)
    : an.y > an.z ? vec2(vPos.z, 0.25 + vPos.x * 0.25)
    : vec2(vPos.x, vPos.y * 0.25);
  vec4 ov = texture2D(uWear, uv);
  diffuseColor.rgb = mix(diffuseColor.rgb, ov.rgb, ov.a);

  float low = 1.0 - smoothstep(0.1, 0.5, vPos.y);
  float dz = min(abs(vPos.z - vWheel.x), abs(vPos.z - vWheel.y));
  float wheel = (1.0 - smoothstep(0.08, 0.2, dz)) * (1.0 - smoothstep(0.3, 0.65, vPos.y));
  float n = wNoise(vPos * vec3(30.0, 16.0, 70.0));
  float fine = wNoise(vPos * vec3(110.0, 60.0, 260.0));

  // Grime: heavy low down and behind the wheels, plus recesses near the sills
  float dirt = clamp(low * 0.75 + wheel * 0.8, 0.0, 1.0) * smoothstep(0.25, 0.8, n * 0.7 + fine * 0.3);
  // Streaks run vertically down the sides, starting below the window line
  float streak = side ? smoothstep(0.62, 0.85, wNoise(vec3(vPos.z * 130.0, vPos.y * 3.0, 4.0)))
    * (1.0 - smoothstep(0.5, 0.7, vPos.y)) * 0.45 : 0.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.055, 0.032), max(dirt * 0.85, streak));

  // Chips: distance to the nearest edge of this part (second smallest face distance)
  vec3 d = max(vHalf - abs(vBox), 0.0);
  float edge = max(min(d.x, d.y), min(max(d.x, d.y), d.z));
  float risk = 0.3 + 0.7 * max(low, wheel);
  float chip = (1.0 - smoothstep(0.0, 0.07 * risk, edge)) * step(0.66 - 0.2 * risk, fine * 0.55 + n * 0.45);
  // Stone chips around the arches and along the sills
  chip = max(chip, step(0.82, fine) * step(0.55, n) * max(wheel, low * 0.6));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.32, 0.33, 0.34), vec3(0.16, 0.06, 0.02), step(0.6, n)), chip);

  // Ambient occlusion toward the underside
  diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 0.3, vPos.y));
  wRough = max(max(dirt, streak), chip);
}
`;

function patch(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.worn) return;
  mat.userData.worn = true;
  const prev = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.uWear = { value: getAtlas() };
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvPos = aPos; vNrm = aNrm; vBox = aBox; vHalf = aHalf; vWheel = aWheel;');
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_BODY)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.92, wRough);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - 0.8 * wRough;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - wRough;\n#endif');
  };
  mat.customProgramCacheKey = () => `${key}|wear`;
  mat.needsUpdate = true;
}

/** Weathers a car's opaque body parts. Wheels, glass, lights and shadows stay clean. */
export function applyWear(rig: CarRig): void {
  const root = rig.root;
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const inWheel = (o: THREE.Object3D | null): boolean =>
    !!o && (rig.wheels.includes(o as THREE.Group) || inWheel(o.parent));
  const parts: { mesh: THREE.Mesh; m: THREE.Matrix4 }[] = [];
  const bounds = new THREE.Box3();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || inWheel(o)) return;
    const mat = o.material;
    if (!(mat instanceof THREE.MeshStandardMaterial) || mat.transparent) return;
    if (rig.headMaterials.includes(mat) || rig.tailMaterials.includes(mat) || rig.policeBars.includes(mat)) return;
    const m = toRoot.clone().multiply(o.matrixWorld);
    o.geometry.computeBoundingBox();
    bounds.union(o.geometry.boundingBox!.clone().applyMatrix4(m));
    parts.push({ mesh: o, m });
  });
  const size = bounds.getSize(new THREE.Vector3());
  const zs = rig.wheels.map((w) => (w.getWorldPosition(new THREE.Vector3()).applyMatrix4(toRoot).z - bounds.min.z) / size.z);
  const wz = [Math.min(...zs), Math.max(...zs)];

  for (const { mesh, m } of parts) {
    const geo = mesh.geometry.clone(); // geometries can be shared with other cars
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const local = geo.boundingBox!;
    const centre = local.getCenter(new THREE.Vector3());
    const scale = new THREE.Vector3().setFromMatrixScale(m);
    const half = local.getSize(new THREE.Vector3()).multiply(scale).multiplyScalar(0.5);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const data = { aPos: [] as number[], aNrm: [] as number[], aBox: [] as number[], aHalf: [] as number[], aWheel: [] as number[] };
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m).sub(bounds.min).divide(size);
      data.aPos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
      data.aNrm.push(v.x, v.y, v.z);
      v.fromBufferAttribute(pos, i).sub(centre).multiply(scale);
      data.aBox.push(v.x, v.y, v.z);
      data.aHalf.push(half.x, half.y, half.z);
      data.aWheel.push(wz[0], wz[1]);
    }
    for (const [name, arr] of Object.entries(data)) {
      geo.setAttribute(name, new THREE.Float32BufferAttribute(arr, name === 'aWheel' ? 2 : 3));
    }
    mesh.geometry = geo;
    patch(mesh.material as THREE.MeshStandardMaterial);
  }
}
