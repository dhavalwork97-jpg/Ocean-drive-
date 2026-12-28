import * as THREE from 'three';
import { createSeededRandom } from '../config';

function appendWithColor(
  targetPos: number[],
  targetCol: number[],
  geo: THREE.BufferGeometry,
  color: THREE.Color,
  matrix?: THREE.Matrix4
): void {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (matrix) nonIdx.applyMatrix4(matrix);
  const pos = nonIdx.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    targetPos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    targetCol.push(color.r, color.g, color.b);
  }
  if (geo.index) nonIdx.dispose();
}

/**
 * Generates a single arched, lush low-poly palm frond geometry extending along +X.
 * Uses a thick V-folded cross-section with a droop curve so fronds read clearly from every angle.
 */
export function createPalmFrondGeometry(length = 3.2, width = 1.05): THREE.BufferGeometry {
  const segs = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = t * length;
    // Graceful upward arch near the crown, then lush tropical droop
    const arch = Math.sin(t * Math.PI * 0.72) * 0.75 - Math.pow(t, 1.9) * 1.65;
    // Full leaf blade width tapering smoothly at tip
    const w = width * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.96 + 0.08) * 0.52;
    positions.push(x, arch + 0.12, 0); // center spine
    positions.push(x, arch - 0.18, -w); // left edge
    positions.push(x, arch - 0.18, w); // right edge
    uvs.push(t, 0.5, t, 0, t, 1);
  }

  for (let i = 0; i < segs; i++) {
    const b = i * 3;
    const n = (i + 1) * 3;
    indices.push(b, b + 1, n, n, b + 1, n + 1);
    indices.push(b, n, b + 2, n, n + 2, b + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved, segmented palm trunk with visible bark rings rooted at y = -0.25.
 * Returns both the geometry and the exact crown attachment point.
 */
export function createPalmTrunkGeometry(
  height = 7.4,
  leanX = 0.65,
  leanZ = 0.0
): { geometry: THREE.BufferGeometry; crown: THREE.Vector3 } {
  const segs = 9;
  const radial = 7;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.25, 0),
    new THREE.Vector3(leanX * 0.25, height * 0.30, leanZ * 0.25),
    new THREE.Vector3(leanX * 0.68, height * 0.68, leanZ * 0.68),
    new THREE.Vector3(leanX, height, leanZ),
  ]);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const pt = curve.getPoint(t);
    const ringBump = i % 2 === 0 ? 1.12 : 0.92;
    const radius = THREE.MathUtils.lerp(0.36, 0.19, t) * ringBump;
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      positions.push(pt.x + Math.cos(a) * radius, pt.y, pt.z + Math.sin(a) * radius);
      uvs.push(j / radial, t * 5);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const next = (j + 1) % radial;
      const a = i * radial + j;
      const b = i * radial + next;
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + next;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Cap top
  const topCenter = curve.getPoint(1);
  const topIdx = positions.length / 3;
  positions.push(topCenter.x, topCenter.y + 0.08, topCenter.z);
  uvs.push(0.5, 1);
  const lastRow = segs * radial;
  for (let j = 0; j < radial; j++) {
    const next = (j + 1) % radial;
    indices.push(lastRow + j, topIdx, lastRow + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geometry: geo, crown: topCenter };
}

/**
 * Builds a single merged, vertex-colored low-poly Palm Tree geometry so trunk,
 * bark rings, coconuts, and 8 fronds are guaranteed to NEVER detach or float.
 */
export function buildMergedPalmGeometry(seed = 101, height = 7.4): THREE.BufferGeometry {
  const rand = createSeededRandom(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();

  // Curved trunk firmly rooted below ground (y = -0.25)
  const leanX = rand(0.42, 0.95);
  const leanZ = rand(-0.22, 0.22);
  const { geometry: trunkGeo, crown } = createPalmTrunkGeometry(height, leanX, leanZ);
  appendWithColor(pos, col, trunkGeo, new THREE.Color('#9c744c'));
  trunkGeo.dispose();

  // Dark fibrous crown collar so fronds visibly emerge from the trunk
  const collarGeo = new THREE.CylinderGeometry(0.28, 0.22, 0.42, 7);
  p.set(crown.x, crown.y - 0.12, crown.z);
  m.compose(p, new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
  appendWithColor(pos, col, collarGeo, new THREE.Color('#6b4d30'), m);
  collarGeo.dispose();

  // Coconut cluster nestled under the fronds
  const nutGeo = new THREE.DodecahedronGeometry(0.18, 0);
  const nutCol = new THREE.Color('#5a3920');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    p.set(crown.x + Math.cos(a) * 0.25, crown.y - 0.18, crown.z + Math.sin(a) * 0.25);
    m.compose(p, new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    appendWithColor(pos, col, nutGeo, nutCol, m);
  }
  nutGeo.dispose();

  // 2 lush rings of fronds (5 lower arching out + 4 upper reaching slightly up)
  const frondGeo = createPalmFrondGeometry(3.25, 1.08);
  const frondColors = [
    new THREE.Color('#238547'),
    new THREE.Color('#2ea656'),
    new THREE.Color('#39be61'),
    new THREE.Color('#29944e'),
  ];

  const totalFronds = 9;
  for (let i = 0; i < totalFronds; i++) {
    const isUpper = i >= 5;
    const yaw = isUpper
      ? ((i - 5) / 4) * Math.PI * 2 + 0.4 + rand(-0.18, 0.18)
      : (i / 5) * Math.PI * 2 + rand(-0.16, 0.16);
    const pitchZ = isUpper ? rand(0.32, 0.50) : rand(-0.08, 0.14);
    const scale = isUpper ? rand(0.76, 0.90) : rand(0.95, 1.16);
    e.set(0, yaw, pitchZ, 'YXZ');
    q.setFromEuler(e);
    p.set(crown.x, crown.y + (isUpper ? 0.10 : 0.02), crown.z);
    s.set(scale, scale, scale);
    m.compose(p, q, s);
    appendWithColor(pos, col, frondGeo, frondColors[i % frondColors.length], m);
  }
  frondGeo.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a single merged, vertex-colored low-poly Alpine Pine Tree geometry
 * firmly rooted at y = -0.25 with rich layered foliage tiers.
 */
export function buildMergedPineGeometry(seed = 202, height = 10.0): THREE.BufferGeometry {
  const rand = createSeededRandom(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);

  // Sturdy tapered trunk firmly rooted
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.48, height * 0.42, 7);
  p.set(0, height * 0.21 - 0.25, 0);
  m.compose(p, q, s);
  appendWithColor(pos, col, trunkGeo, new THREE.Color('#5a3f2b'), m);
  trunkGeo.dispose();

  // 4 overlapping faceted evergreen tiers
  const tiers = [
    { y: 0.34, r: 2.75, h: 3.4, c: '#194a30' },
    { y: 0.54, r: 2.25, h: 3.0, c: '#215e3d' },
    { y: 0.72, r: 1.65, h: 2.5, c: '#2a734b' },
    { y: 0.89, r: 1.05, h: 2.1, c: '#368d5c' },
  ];

  tiers.forEach((tier, idx) => {
    const cone = new THREE.ConeGeometry(tier.r, tier.h, 7);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), idx * 0.48 + rand(-0.2, 0.2));
    p.set(0, height * tier.y, 0);
    m.compose(p, q, s);
    appendWithColor(pos, col, cone, new THREE.Color(tier.c), m);
    cone.dispose();
  });

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a low-poly coastal shrub cluster with bright hibiscus blossoms.
 */
export function buildCoastalBushGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();

  const puffGeo = new THREE.DodecahedronGeometry(0.65, 0);
  const blobs: Array<[number, number, number, number, string]> = [
    [0, 0.42, 0, 1.0, '#2c7d42'],
    [-0.48, 0.32, 0.22, 0.75, '#35914e'],
    [0.46, 0.30, -0.18, 0.78, '#266d3a'],
    [0.12, 0.72, 0.25, 0.24, '#ff5d8f'], // tropical blossom
    [-0.32, 0.56, -0.15, 0.20, '#ffd23f'],
  ];
  for (const [x, y, z, sc, hex] of blobs) {
    p.set(x, y, z);
    s.set(sc, sc * 0.85, sc);
    m.compose(p, q, s);
    appendWithColor(pos, col, puffGeo, new THREE.Color(hex), m);
  }
  puffGeo.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Standalone detailed low-poly Palm Tree group (used for GLB export).
 */
export function createPalmTree(opts: { seed?: number; height?: number } = {}): THREE.Group {
  const group = new THREE.Group();
  group.name = 'PalmTree';
  const geo = buildMergedPalmGeometry(opts.seed ?? 101, opts.height ?? 7.4);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  group.add(new THREE.Mesh(geo, mat));
  return group;
}

/**
 * Standalone detailed low-poly Alpine Pine Tree group (used for GLB export).
 */
export function createPineTree(opts: { seed?: number; height?: number } = {}): THREE.Group {
  const group = new THREE.Group();
  group.name = 'PineTree';
  const geo = buildMergedPineGeometry(opts.seed ?? 202, opts.height ?? 10.0);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
    flatShading: true,
  });
  group.add(new THREE.Mesh(geo, mat));
  return group;
}
