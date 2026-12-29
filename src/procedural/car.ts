import * as THREE from 'three';
import { bindTrackUniforms } from '../shaders';
import {
  createBrakeRotorTexture,
  createCarLiveryMaterial,
  getMaterial,
  meterUV,
  SURFACES,
  type SurfaceKind,
} from '../textures';
import type { CarId, TrafficKind } from '../types';

export interface CarRig {
  root: THREE.Group;
  bodyMesh?: THREE.Mesh;
  paintMaterials: THREE.MeshStandardMaterial[];
  wheels: THREE.Group[];
  frontPivots: THREE.Group[];
  tailMaterials: THREE.MeshStandardMaterial[];
  headMaterials: THREE.MeshStandardMaterial[];
  policeBars: THREE.MeshStandardMaterial[];
  exhaustZ?: number;
  exhaustOffsets?: Array<[number, number]>;
  wheelRadius?: number;
  wheelSpinSign?: number;
  setPaint: (hex: string) => void;
}

export interface CarOptions {
  carId?: CarId;
  paintHex?: string;
  livery?: boolean;
  isPolice?: boolean;
  accentHex?: string;
  withWing?: boolean;
  ghost?: boolean;
}

let cachedLiveryMat: THREE.MeshStandardMaterial | null = null;
let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedPlateTex: THREE.CanvasTexture | null = null;
let cachedRotorTex: THREE.CanvasTexture | null = null;
let cachedRearGlassTex: THREE.CanvasTexture | null = null;
let cachedBadgeTex: THREE.CanvasTexture | null = null;

function getLiveryMat(): THREE.MeshStandardMaterial {
  if (!cachedLiveryMat) {
    cachedLiveryMat = createCarLiveryMaterial();
    bindTrackUniforms(cachedLiveryMat);
  }
  return cachedLiveryMat;
}

function getRotorTex(): THREE.CanvasTexture {
  if (!cachedRotorTex) cachedRotorTex = createBrakeRotorTexture();
  return cachedRotorTex;
}

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.translate(64, 128);
  g.scale(1, 2);
  g.translate(-64, -128);
  const grad = g.createRadialGradient(64, 128, 0, 64, 128, 64);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    grad.addColorStop(t, `rgba(0,0,0,${(0.85 * (Math.exp(-3.2 * t * t) - Math.exp(-3.2)) / (1 - Math.exp(-3.2))).toFixed(3)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 64, 128, 128);
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

function addContactShadow(parent: THREE.Object3D, width = 2.75, length = 5.55): void {
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
  });
  bindTrackUniforms(mat);
  const shadow = new THREE.Mesh(geo, mat);
  shadow.position.set(0, 0.032, 0.04);
  parent.add(shadow);
  // A fainter, longer copy falls away from the sun
  const cast = new THREE.Mesh(geo, mat.clone());
  (cast.material as THREE.MeshBasicMaterial).opacity = 0.45;
  bindTrackUniforms(cast.material as THREE.MeshBasicMaterial);
  cast.position.set(0.55, 0.028, 0.75);
  cast.rotation.y = 0.66;
  cast.scale.set(1.05, 1, 1.15);
  parent.add(cast);
}

/**
 * Glossy metallic automotive clearcoat paint using MeshPhysicalMaterial.
 */
function makeClearcoatPaint(hex: string, ghost = false): THREE.MeshStandardMaterial {
  if (ghost) return makeGhostMat();
  const pm = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    metalness: 0.52,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.98,
    envMapIntensity: 1.35,
  });
  bindTrackUniforms(pm);
  return pm;
}

function makeGhostMat(): THREE.MeshStandardMaterial {
  const gm = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2efaff'),
    emissive: new THREE.Color('#19e6ff'),
    emissiveIntensity: 1.4,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    roughness: 0.2,
  });
  bindTrackUniforms(gm);
  return gm;
}

function makeCarbonMat(ghost = false): THREE.MeshStandardMaterial {
  if (ghost) return makeGhostMat();
  const s = SURFACES.carbon;
  const cm = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c8cdd6'),
    map: s.map,
    roughnessMap: s.roughnessMap,
    normalMap: s.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.55,
    metalness: 0.32,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.15,
  });
  bindTrackUniforms(cm);
  return cm;
}

function makeChromeMat(hex = '#dde3ec', ghost = false): THREE.MeshStandardMaterial {
  if (ghost) return makeGhostMat();
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    metalness: 0.96,
    roughness: 0.08,
    clearcoat: 0.4,
    envMapIntensity: 1.4,
  });
  bindTrackUniforms(m);
  return m;
}

function makeTintedGlassMat(ghost = false): THREE.MeshStandardMaterial {
  if (ghost) return makeGhostMat();
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#122436'),
    metalness: 0.14,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    transparent: true,
    opacity: 0.64,
    envMapIntensity: 1.45,
    side: THREE.DoubleSide,
  });
  bindTrackUniforms(m);
  return m;
}

function makeMat(color: string, kind: SurfaceKind, ghost = false): THREE.MeshStandardMaterial {
  if (ghost) return makeGhostMat();
  const m = getMaterial(color, kind).clone();
  bindTrackUniforms(m);
  return m;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const geo = meterUV(new THREE.BoxGeometry(w, h, d), 0.75);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addPillar(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  thicknessX: number,
  thicknessZ: number,
  mat: THREE.Material
): void {
  const dir = to.clone().sub(from);
  const len = dir.length();
  const geo = new THREE.BoxGeometry(thicknessX, len, thicknessZ);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
}

function mapCarUV(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.rotateY(Math.PI / 2);
  geo.translate(-0.96, 0, 0);
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    let u = 0;
    let v = 0;
    if (Math.abs(nx) > 0.5) {
      u = (2.3 + (nx < 0 ? z : -z)) * 200;
      v = (nx < 0 ? 0 : 200) + (1.25 - y) * 200;
    } else if (Math.abs(ny) > 0.5) {
      u = (z + 2.3) * 200;
      v = 400 + (x + 1.05) * 200;
    } else {
      u = nz < 0 ? (1.05 - x) * 200 : 460 + (x + 1.05) * 200;
      v = 820 + (1.25 - y) * 200;
    }
    uv.setXY(i, u / 1024, 1 - v / 1024);
  }
  return geo;
}

function addCabinSolid(parent: THREE.Object3D, pts: Array<[number, number, number]>, mat: THREE.Material): void {
  const verts: number[] = [];
  const faces: Array<[number, number, number, number]> = [
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
    [4, 5, 6, 7],
  ];
  for (const [a, b, c, d] of faces) {
    for (const idx of [a, b, c, a, c, d]) {
      verts.push(...pts[idx]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((verts.length / 3) * 2), 2));
  geo.computeVertexNormals();
  meterUV(geo, 3);
  parent.add(new THREE.Mesh(geo, mat));
}

function getPlateTex(): THREE.CanvasTexture {
  if (cachedPlateTex) return cachedPlateTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#dce7f2');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#18b7ad';
  g.fillRect(0, 0, 256, 12);
  g.fillRect(0, 84, 256, 12);
  g.strokeStyle = '#142d47';
  g.lineWidth = 4;
  g.strokeRect(4, 4, 248, 88);
  g.fillStyle = '#142d47';
  g.font = 'bold italic 40px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('MIAMI 86', 128, 52);
  g.fillStyle = '#ff2a8a';
  g.beginPath();
  g.arc(16, 48, 4, 0, Math.PI * 2);
  g.arc(240, 48, 4, 0, Math.PI * 2);
  g.fill();
  cachedPlateTex = new THREE.CanvasTexture(c);
  cachedPlateTex.colorSpace = THREE.SRGBColorSpace;
  return cachedPlateTex;
}

function getRearGlassTex(): THREE.CanvasTexture {
  if (cachedRearGlassTex) return cachedRearGlassTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(18,36,54,0.68)';
  g.fillRect(0, 0, 256, 128);
  // Dark ceramic frit border
  g.strokeStyle = '#090d12';
  g.lineWidth = 18;
  g.strokeRect(0, 0, 256, 128);
  // Fine horizontal defroster lines
  g.strokeStyle = 'rgba(160,115,75,0.42)';
  g.lineWidth = 2;
  for (let y = 26; y <= 104; y += 13) {
    g.beginPath();
    g.moveTo(22, y);
    g.lineTo(234, y);
    g.stroke();
  }
  cachedRearGlassTex = new THREE.CanvasTexture(c);
  cachedRearGlassTex.colorSpace = THREE.SRGBColorSpace;
  return cachedRearGlassTex;
}

function getBadgeTex(): THREE.CanvasTexture {
  if (cachedBadgeTex) return cachedBadgeTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 48;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 48);
  g.fillStyle = '#e5edf7';
  g.font = 'italic 900 28px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('HORIZON GT', 128, 26);
  cachedBadgeTex = new THREE.CanvasTexture(c);
  cachedBadgeTex.colorSpace = THREE.SRGBColorSpace;
  return cachedBadgeTex;
}

/**
 * Rounded automotive tire profile via LatheGeometry so tire shoulders look sculpted & plush.
 */
function createSculptedTireGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.275, -0.175),
    new THREE.Vector2(0.36, -0.18),
    new THREE.Vector2(0.398, -0.155),
    new THREE.Vector2(0.412, -0.105),
    new THREE.Vector2(0.412, 0.105),
    new THREE.Vector2(0.398, 0.155),
    new THREE.Vector2(0.36, 0.18),
    new THREE.Vector2(0.275, 0.175),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

/**
 * Real cambered airfoil wing blade geometry spanning X, chord along Z.
 */
function createAirfoilWingGeo(span: number, chord = 0.44): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-chord * 0.5, 0.02);
  s.quadraticCurveTo(-chord * 0.12, -0.022, chord * 0.5, 0.042);
  s.lineTo(chord * 0.5, 0.068);
  s.quadraticCurveTo(-chord * 0.08, 0.036, -chord * 0.5, 0.045);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: span,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(span * 0.5, 0, 0);
  meterUV(geo, 0.55);
  return geo;
}

export function createDetailedCar(opts: CarOptions = {}): CarRig {
  const {
    carId = 'wedge',
    paintHex = '#f7f8f5',
    livery = false,
    isPolice = false,
    accentHex = '#e02f43',
    withWing = true,
    ghost = false,
  } = opts;

  const root = new THREE.Group();
  const wheels: THREE.Group[] = [];
  const frontPivots: THREE.Group[] = [];
  const tailMaterials: THREE.MeshStandardMaterial[] = [];
  const headMaterials: THREE.MeshStandardMaterial[] = [];
  const policeBars: THREE.MeshStandardMaterial[] = [];
  const paintMaterials: THREE.MeshStandardMaterial[] = [];

  if (!ghost) addContactShadow(root, carId === 'muscle' ? 2.9 : 2.74, 5.55);

  const bodyMat = ghost
    ? makeGhostMat()
    : livery && carId === 'wedge'
    ? getLiveryMat()
    : makeClearcoatPaint(paintHex, false);
  if (!ghost && !(livery && carId === 'wedge')) paintMaterials.push(bodyMat);

  const paintPartMat = ghost ? bodyMat : makeClearcoatPaint(paintHex, false);
  if (!ghost) paintMaterials.push(paintPartMat);

  const carbonMat = makeCarbonMat(ghost);
  const darkTrim = makeMat('#14171d', 'grain', ghost);
  const darkerTrim = makeMat('#080a0e', 'grain', ghost);
  const accentMat = makeClearcoatPaint(accentHex, ghost);
  const glassMat = makeTintedGlassMat(ghost);
  const chromeMat = makeChromeMat('#dce4ee', ghost);
  const smokedChromeMat = makeChromeMat('#383f4a', ghost);
  const tireMat = makeMat('#15171c', 'tread', ghost);
  const rimMat = makeChromeMat('#2b303a', ghost);
  const hubMat = makeChromeMat(accentHex, ghost);

  // --- 1. Sculpted Widebody Main Shell ---
  const wedge = new THREE.Shape();
  const profile: Array<[number, number]> =
    carId === 'muscle'
      ? [
          [-2.28, 0.34],
          [2.32, 0.34],
          [2.34, 0.72],
          [2.26, 0.90],
          [1.45, 0.95],
          [0.95, 0.95],
          [-0.65, 0.95],
          [-1.95, 0.85],
          [-2.28, 0.72],
        ]
      : carId === 'rally'
      ? [
          [-2.08, 0.34],
          [2.08, 0.34],
          [2.10, 0.76],
          [2.02, 0.94],
          [0.92, 0.97],
          [-0.60, 0.96],
          [-1.82, 0.82],
          [-2.08, 0.68],
        ]
      : [
          [-2.26, 0.34],
          [2.28, 0.32],
          [2.34, 0.56],
          [2.24, 0.86],
          [2.04, 0.94], // subtle integrated ducktail lip
          [1.30, 0.94],
          [0.65, 0.94],
          [-0.62, 0.96],
          [-1.82, 0.76],
          [-2.22, 0.54],
        ];
  profile.forEach(([z, y], idx) => (idx === 0 ? wedge.moveTo(z, y) : wedge.lineTo(z, y)));
  wedge.closePath();

  const bodyGeo = mapCarUV(
    new THREE.ExtrudeGeometry(wedge, {
      depth: 1.92,
      bevelEnabled: true,
      bevelThickness: 0.105,
      bevelSize: 0.068,
      bevelSegments: 4,
    })
  );

  // Muscular Coke-bottle sculpting: flared rear fenders, shoulder beltline crease, waist pinch, tapered nose
  const bp = bodyGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const y = bp.getY(i);
    const z = bp.getZ(i);
    const baseW = carId === 'muscle' ? 1.05 : carId === 'rally' ? 0.99 : 1.02;
    const rearHaunch = Math.exp(-Math.pow((z - 1.38) / 0.76, 2)) * 0.165;
    const frontArch = Math.exp(-Math.pow((z + 1.40) / 0.64, 2)) * 0.085;
    const waistPinch = Math.exp(-Math.pow((z - 0.05) / 0.65, 2)) * -0.068;
    const rockerTuck = y < 0.48 ? 0.95 : 1.0;
    const shoulderCrease = Math.exp(-Math.pow((y - 0.74) / 0.12, 2)) * 0.032;
    const upperTaper = y > 0.76 ? (carId === 'muscle' ? 0.94 : 0.855) : 1.0;
    const noseTaper = z < -1.42 ? (carId === 'wedge' ? 0.83 : 0.92) : 1.0;
    const tailTaper = z > 1.92 ? 0.95 : 1.0;

    bp.setX(
      i,
      x * (baseW + rearHaunch + frontArch + waistPinch + shoulderCrease) * rockerTuck * upperTaper * noseTaper * tailTaper
    );
    // Subtle curved crown across hood & rear deck
    if (y > 0.80) {
      const centerBump = Math.max(0, 1 - Math.abs(x) / 1.02) * 0.038;
      bp.setY(i, y + centerBump);
    }
  }
  bodyGeo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'CarBody';
  root.add(bodyMesh);

  const rearZ = carId === 'rally' ? 2.10 : 2.32;
  const noseZ = carId === 'rally' ? -2.08 : -2.28;

  // --- 2. Subtle Panel Separation Lines (visible across all solid & metallic colors) ---
  if (!ghost) {
    const seamMat = darkerTrim;
    // Trunk / engine bay rear deck seam
    addBox(root, 1.38, 0.012, 0.018, seamMat, 0, 0.99, 1.72);
    // Rear bumper cut line wrapping rear corners
    addBox(root, 1.88, 0.014, 0.016, seamMat, 0, 0.62, rearZ + 0.02);
    // Hood front cut seam
    addBox(root, 1.36, 0.012, 0.018, seamMat, 0, 0.88, -1.78);
    // Door seams on both sides
    for (const s of [-1, 1]) {
      addBox(root, 0.015, 0.56, 0.018, seamMat, s * 1.02, 0.66, -0.62);
      addBox(root, 0.015, 0.56, 0.018, seamMat, s * 1.04, 0.66, 0.64);
      // Recessed side fender gill strakes behind front wheels
      for (let k = 0; k < 2; k++) {
        addBox(root, 0.04, 0.14, 0.035, carbonMat, s * 1.05, 0.64, -0.94 + k * 0.11);
      }
      // Subtle round fuel filler cap on right rear haunch
      if (s > 0) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.015, 12), seamMat);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(1.03, 0.89, 1.18);
        root.add(cap);
      }
    }
  }

  // --- 3. Car-specific Hood & Deck Aero Details ---
  if (carId === 'muscle') {
    addBox(root, 0.66, 0.18, 0.88, carbonMat, 0, 0.97, -1.24);
    addBox(root, 0.58, 0.10, 0.06, darkerTrim, 0, 0.99, -1.68);
    for (const sx of [-0.28, 0.28]) {
      addBox(root, 0.15, 0.022, 4.42, accentMat, sx, 0.96, 0.0);
    }
  } else if (carId === 'rally') {
    addBox(root, 0.44, 0.10, 0.46, carbonMat, 0, 1.49, 0.08);
    for (const lx of [-0.46, -0.16, 0.16, 0.46]) {
      addBox(root, 0.18, 0.14, 0.12, darkTrim, lx, 0.78, -2.10);
    }
  } else {
    // Wedge GT recessed hood radiator extractor vent
    addBox(root, 0.94, 0.035, 0.54, carbonMat, 0, 0.79, -1.35);
    for (let k = 0; k < 3; k++) {
      addBox(root, 0.86, 0.022, 0.055, darkerTrim, 0, 0.81, -1.52 + k * 0.16);
    }
  }

  // --- 4. Cabin Greenhouse, Pillars, Rear Windshield & Cockpit Interior ---
  const roofH = carId === 'rally' ? 1.40 : carId === 'muscle' ? 1.32 : 1.30;
  const roofZ0 = carId === 'rally' ? -0.18 : -0.02;
  const roofZ1 = carId === 'rally' ? 1.25 : 0.62;
  const baseRearZ = carId === 'rally' ? 1.56 : 1.04;
  addCabinSolid(
    root,
    [
      [-0.82, 0.92, -0.78],
      [0.82, 0.92, -0.78],
      [0.84, 0.96, baseRearZ],
      [-0.84, 0.96, baseRearZ],
      [-0.59, roofH, roofZ0],
      [0.59, roofH, roofZ0],
      [0.61, roofH, roofZ1],
      [-0.61, roofH, roofZ1],
    ],
    glassMat
  );

  // Rear windshield ceramic frit border + subtle defroster lines
  if (!ghost) {
    const rwMat = new THREE.MeshPhysicalMaterial({
      map: getRearGlassTex(),
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    bindTrackUniforms(rwMat);
    const rwDir = new THREE.Vector3(0, roofH - 0.96, roofZ1 - baseRearZ);
    const rwLen = rwDir.length();
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.18, rwLen), rwMat);
    rw.position.set(0, (roofH + 0.96) * 0.5, (roofZ1 + baseRearZ) * 0.5 + 0.015);
    rw.rotation.x = -Math.atan2(baseRearZ - roofZ1, roofH - 0.96);
    root.add(rw);
  }

  // Sculpted carbon/painted roof cap
  const roofGeo = new THREE.BoxGeometry(1.24, 0.072, roofZ1 - roofZ0 + 0.18, 4, 1, 2);
  const rp = roofGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const rx = rp.getX(i);
    if (rp.getY(i) > 0) rp.setY(i, rp.getY(i) + (1 - Math.abs(rx) / 0.65) * 0.038);
  }
  roofGeo.computeVertexNormals();
  const roofMesh = new THREE.Mesh(roofGeo, isPolice ? darkTrim : carId === 'wedge' ? carbonMat : paintPartMat);
  roofMesh.position.set(0, roofH + 0.015, (roofZ0 + roofZ1) * 0.5);
  root.add(roofMesh);

  // Sculpted A-pillars, B-pillars & sweeping C-pillar flying buttresses
  for (const s of [-1, 1]) {
    addPillar(
      root,
      new THREE.Vector3(s * 0.80, 0.93, -0.76),
      new THREE.Vector3(s * 0.58, roofH, roofZ0),
      0.064,
      0.082,
      paintPartMat
    );
    addPillar(
      root,
      new THREE.Vector3(s * 0.83, 0.94, 0.22),
      new THREE.Vector3(s * 0.60, roofH, 0.28),
      0.052,
      0.068,
      carbonMat
    );
    addPillar(
      root,
      new THREE.Vector3(s * 0.82, 0.94, baseRearZ + (carId === 'wedge' ? 0.62 : 0.04)),
      new THREE.Vector3(s * 0.59, roofH, roofZ1),
      0.118,
      0.135,
      paintPartMat
    );
  }

  // Visible cockpit interior
  if (!ghost) {
    const seatMat = makeMat('#1f222a', 'grain', false);
    const dashMat = makeMat('#14161c', 'grain', false);
    for (const sx of [-0.36, 0.36]) {
      addBox(root, 0.42, 0.09, 0.46, seatMat, sx, 0.94, 0.18);
      addBox(root, 0.40, 0.34, 0.10, seatMat, sx, 1.09, 0.39);
      addBox(root, 0.22, 0.12, 0.08, accentMat, sx, 1.24, 0.40);
    }
    addBox(root, 0.18, 0.16, 0.85, dashMat, 0, 0.97, 0.02);
    addBox(root, 1.24, 0.16, 0.32, dashMat, 0, 1.03, -0.46);
    const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.02, 6, 12), dashMat);
    wheelRing.position.set(-0.36, 1.08, -0.26);
    wheelRing.rotation.x = -0.35;
    root.add(wheelRing);
  }

  // Wedge GT visible engine bay intake manifold + carbon louvers
  if (carId === 'wedge') {
    if (!ghost) {
      addBox(root, 1.12, 0.05, 0.92, darkerTrim, 0, 0.945, 1.44);
      for (const ex of [-0.32, 0.32]) {
        addBox(root, 0.18, 0.075, 0.68, accentMat, ex, 0.96, 1.44);
        addBox(root, 0.09, 0.085, 0.62, chromeMat, ex * 0.48, 0.965, 1.44);
      }
    }
    for (let i = 0; i < 6; i++) {
      const slat = addBox(root, 1.22, 0.028, 0.09, carbonMat, 0, 1.005, 1.08 + i * 0.155);
      slat.rotation.x = -0.18;
    }
  }

  // --- 5. Side Intakes, Carbon Skirts, Aero Mirrors & Rear Wing ---
  for (const s of [-1, 1]) {
    // Deep recessed side air intake with carbon splitter vane
    addBox(root, 0.14, 0.28, 0.72, darkerTrim, s * 1.04, 0.62, 0.56);
    addBox(root, 0.15, 0.032, 0.64, carbonMat, s * 1.055, 0.62, 0.56);

    // Sculpted side skirt with rear aero shark-fin winglet
    addBox(root, 0.16, 0.075, 2.22, carbonMat, s * 1.02, 0.325, 0.0);
    addBox(root, 0.032, 0.22, 0.24, carbonMat, s * 1.09, 0.40, 0.92);

    // Realistic teardrop aerodynamic side mirrors with carbon stalk & reflective glass
    addPillar(
      root,
      new THREE.Vector3(s * 0.90, 0.94, -0.58),
      new THREE.Vector3(s * 1.14, 1.04, -0.56),
      0.04,
      0.055,
      carbonMat
    );
    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), paintPartMat);
    mirrorCap.scale.set(1.32, 0.68, 0.92);
    mirrorCap.position.set(s * 1.17, 1.04, -0.56);
    root.add(mirrorCap);
    if (!ghost) {
      const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.085), chromeMat);
      mGlass.position.set(s * 1.17, 1.04, -0.475);
      root.add(mGlass);
    }
  }

  // Real cambered airfoil GT / Rally wing with swept swan-neck brackets & Gurney flap
  if (withWing) {
    const wy = carId === 'rally' ? 1.48 : 1.27;
    const wz = rearZ - 0.20;
    const span = 2.08;
    const blade = new THREE.Mesh(createAirfoilWingGeo(span, 0.44), carbonMat);
    blade.position.set(0, wy, wz);
    blade.rotation.x = 0.08; // authentic downforce pitch
    root.add(blade);

    // Carbon trailing Gurney flap
    addBox(root, span - 0.06, 0.042, 0.03, darkerTrim, 0, wy + 0.068, wz + 0.21);

    // Swept swan-neck mounting brackets curving over the deck into top of airfoil
    for (const s of [-1, 1]) {
      const bx = s * 0.58;
      const pylonPts: Array<[number, number]> = [
        [rearZ - 0.34, 0.94],
        [rearZ - 0.30, wy + 0.12],
        [rearZ - 0.16, wy + 0.12],
        [rearZ - 0.14, wy + 0.04],
        [rearZ - 0.24, wy + 0.04],
        [rearZ - 0.24, 0.94],
      ];
      const pyShape = new THREE.Shape();
      pylonPts.forEach(([pz, py], idx) => (idx === 0 ? pyShape.moveTo(pz, py) : pyShape.lineTo(pz, py)));
      pyShape.closePath();
      const pyGeo = new THREE.ExtrudeGeometry(pyShape, { depth: 0.048, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008 });
      pyGeo.rotateY(Math.PI / 2);
      pyGeo.translate(bx - 0.024, 0, 0);
      const pylon = new THREE.Mesh(pyGeo, smokedChromeMat);
      root.add(pylon);

      // Sculpted aero endplates with accent trim
      const epShape = new THREE.Shape();
      epShape.moveTo(-0.28, -0.09);
      epShape.lineTo(0.28, -0.05);
      epShape.lineTo(0.32, 0.12);
      epShape.lineTo(-0.20, 0.10);
      epShape.closePath();
      const epGeo = new THREE.ExtrudeGeometry(epShape, { depth: 0.028, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006 });
      epGeo.rotateY(Math.PI / 2);
      const ep = new THREE.Mesh(epGeo, carbonMat);
      ep.position.set(s * (span * 0.5 + 0.014) - 0.014, wy + 0.02, wz);
      root.add(ep);
      addBox(root, 0.036, 0.035, 0.44, accentMat, s * (span * 0.5 + 0.018), wy + 0.05, wz + 0.02);
    }
  }

  // --- 6. Sculpted Rear Bumper, Carbon Diffuser, Aero Vents & Quad Heat-Blued Exhausts ---
  // Recessed dark rear fascia panel
  addBox(root, 1.90, 0.34, 0.11, darkerTrim, 0, 0.78, rearZ - 0.02);
  // Paint-matched lower bumper corners framing diffuser cleanly
  for (const s of [-1, 1]) {
    addBox(root, 0.30, 0.30, 0.18, paintPartMat, s * 0.88, 0.46, rearZ - 0.04);
    // Corner vertical heat-extractor vents
    addBox(root, 0.12, 0.24, 0.06, darkerTrim, s * 0.90, 0.72, rearZ + 0.01);
  }
  // Carbon-fiber lower diffuser tray + 6 vertical aero strakes
  addBox(root, 1.62, 0.19, 0.32, carbonMat, 0, 0.34, rearZ - 0.09);
  for (const x of [-0.72, -0.44, -0.15, 0.15, 0.44, 0.72]) {
    const fin = addBox(root, 0.036, 0.23, 0.36, carbonMat, x, 0.32, rearZ - 0.02);
    fin.rotation.x = 0.08;
  }

  // Quad rolled chrome/titanium exhaust outlets with blue heat-tinted tips & dark inner bores
  const outerPipeGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.22, 16);
  const rimTipGeo = new THREE.TorusGeometry(0.064, 0.012, 8, 16);
  const innerBoreGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.23, 14);
  const heatBlueMat = makeChromeMat('#4e9eff', ghost);
  for (const x of [-0.56, -0.40, 0.40, 0.56]) {
    const outer = new THREE.Mesh(outerPipeGeo, chromeMat);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(x, 0.425, rearZ + 0.055);
    const tip = new THREE.Mesh(rimTipGeo, heatBlueMat);
    tip.position.set(x, 0.425, rearZ + 0.16);
    const inner = new THREE.Mesh(innerBoreGeo, darkerTrim);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(x, 0.425, rearZ + 0.065);
    root.add(outer, tip, inner);
  }

  // Recessed license plate cove, chrome-framed plate, LED plate light & metallic GT badge
  if (!ghost) {
    addBox(root, 0.58, 0.22, 0.05, darkerTrim, 0, 0.57, rearZ + 0.01);
    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex() });
    bindTrackUniforms(plateMat);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.17), plateMat);
    plate.position.set(0, 0.57, rearZ + 0.052);
    root.add(plate);

    // Subtle white LED plate illuminator bar
    const pLightMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#dceeff',
      emissiveIntensity: 2.2,
    });
    bindTrackUniforms(pLightMat);
    addBox(root, 0.24, 0.02, 0.03, pLightMat, 0, 0.665, rearZ + 0.05);

    // Metallic rear GT crest badge centered above license plate cove
    const badgeMat = new THREE.MeshBasicMaterial({ map: getBadgeTex(), transparent: true });
    bindTrackUniforms(badgeMat);
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.105), badgeMat);
    badge.position.set(0, 0.895, rearZ + 0.035);
    root.add(badge);
  }

  // --- 7. Front Carbon Splitter, Dive Canards & Air Intake ---
  addBox(root, 1.98, 0.055, 0.42, carbonMat, 0, 0.295, noseZ - 0.02);
  addBox(root, 1.28, 0.18, 0.12, darkerTrim, 0, 0.41, noseZ + 0.01);
  for (const s of [-1, 1]) {
    const canard = addBox(root, 0.22, 0.028, 0.26, carbonMat, s * 0.94, 0.42, noseZ + 0.12);
    canard.rotation.z = s * 0.24;
  }

  // --- 8. Layered Circular LED Taillights + CHMSL Third Brake Strip + F1 Fog Light ---
  const bezelGeo = new THREE.TorusGeometry(0.132, 0.022, 8, 20);
  const bowlGeo = new THREE.CylinderGeometry(0.118, 0.118, 0.045, 16);
  bowlGeo.rotateX(Math.PI / 2);
  const outerRingGeo = new THREE.TorusGeometry(0.105, 0.018, 8, 20);
  const innerRingGeo = new THREE.TorusGeometry(0.056, 0.014, 8, 16);
  const corePinGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.055, 12);
  corePinGeo.rotateX(Math.PI / 2);

  const tailOuterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(ghost ? '#19e6ff' : '#260004'),
    emissive: new THREE.Color(ghost ? '#19e6ff' : '#ff0a1e'),
    emissiveIntensity: ghost ? 1.8 : 3.6,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
    roughness: 0.14,
  });
  const tailInnerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(ghost ? '#19e6ff' : '#3a0006'),
    emissive: new THREE.Color(ghost ? '#19e6ff' : '#ff321c'),
    emissiveIntensity: ghost ? 1.6 : 2.8,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
    roughness: 0.12,
  });
  const tailBowlMat = ghost
    ? tailOuterMat
    : new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#240206'),
        roughness: 0.12,
        metalness: 0.35,
        clearcoat: 1.0,
      });
  bindTrackUniforms(tailOuterMat);
  bindTrackUniforms(tailInnerMat);
  bindTrackUniforms(tailBowlMat);

  for (const x of [-0.69, -0.39, 0.39, 0.69]) {
    const bezel = new THREE.Mesh(bezelGeo, smokedChromeMat);
    bezel.position.set(x, 0.78, rearZ + 0.036);
    const bowl = new THREE.Mesh(bowlGeo, tailBowlMat);
    bowl.position.set(x, 0.78, rearZ + 0.022);
    const outerLed = new THREE.Mesh(outerRingGeo, tailOuterMat);
    outerLed.position.set(x, 0.78, rearZ + 0.046);
    const innerLed = new THREE.Mesh(innerRingGeo, tailInnerMat);
    innerLed.position.set(x, 0.78, rearZ + 0.049);
    const pin = new THREE.Mesh(corePinGeo, chromeMat);
    pin.position.set(x, 0.78, rearZ + 0.032);
    root.add(bezel, bowl, outerLed, innerLed, pin);
  }
  // High-mounted center third brake light bar (CHMSL) + diffuser F1 rain light
  addBox(root, 0.68, 0.028, 0.035, tailOuterMat, 0, roofH + 0.015, roofZ1 + 0.08);
  addBox(root, 0.10, 0.075, 0.035, tailInnerMat, 0, 0.30, rearZ + 0.075);
  // Subtle lower bumper red reflector blades
  for (const s of [-1, 1]) {
    addBox(root, 0.24, 0.024, 0.025, tailInnerMat, s * 0.80, 0.44, rearZ + 0.045);
  }
  tailMaterials.push(tailOuterMat, tailInnerMat);

  // --- 9. Sculpted Dual-Projector LED Headlights + DRL Eyebrows ---
  const headMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eef6ff'),
    emissive: new THREE.Color(ghost ? '#19f0ff' : '#cfe6ff'),
    emissiveIntensity: ghost ? 1.4 : 2.8,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
    roughness: 0.08,
  });
  bindTrackUniforms(headMat);
  const projGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.04, 12);
  projGeo.rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const hx = s * 0.63;
    addBox(root, 0.42, 0.12, 0.08, darkerTrim, hx, 0.49, noseZ + 0.01);
    for (const dx of [-0.09, 0.09]) {
      const proj = new THREE.Mesh(projGeo, headMat);
      proj.position.set(hx + dx, 0.49, noseZ - 0.025);
      root.add(proj);
    }
    // Crisp DRL lightbar eyebrow
    addBox(root, 0.40, 0.022, 0.04, headMat, hx, 0.545, noseZ - 0.02);
  }
  headMaterials.push(headMat);

  // --- 10. Sculpted Tires, Deep-Dish Forged Split-Spoke Wheels, Cross-Drilled Rotors & Calipers ---
  const tireGeo = createSculptedTireGeo();
  const barrelOuterGeo = new THREE.CylinderGeometry(0.285, 0.285, 0.36, 20, 1, true);
  barrelOuterGeo.rotateZ(Math.PI / 2);
  const lipGeo = new THREE.TorusGeometry(0.278, 0.016, 8, 20);
  lipGeo.rotateY(Math.PI / 2);
  const rotorGeo = new THREE.CylinderGeometry(0.225, 0.225, 0.045, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.11, 0.18, 0.115);
  const hubGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.39, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.045, 0.22, 0.026);
  const archGeo = new THREE.TorusGeometry(0.48, 0.072, 8, 18, Math.PI);
  const flareGeo = new THREE.TorusGeometry(0.525, 0.046, 8, 18, Math.PI);

  const rotorMat = ghost
    ? makeGhostMat()
    : new THREE.MeshStandardMaterial({
        map: getRotorTex(),
        metalness: 0.88,
        roughness: 0.26,
      });
  if (!ghost) bindTrackUniforms(rotorMat);
  const caliperMat = makeClearcoatPaint(accentHex === '#15181e' ? '#e02f43' : accentHex, ghost);

  for (const s of [-1, 1]) {
    for (const z of [-1.40, 1.36]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 1.05, 0.41, z);
      root.add(pivot);
      if (z < 0) frontPivots.push(pivot);

      if (!ghost) {
        const caliper = new THREE.Mesh(caliperGeo, caliperMat);
        caliper.position.set(s * 0.105, 0.10, -0.155);
        pivot.add(caliper);
      }

      const spin = new THREE.Group();
      pivot.add(spin);
      wheels.push(spin);

      const tire = new THREE.Mesh(tireGeo, tireMat);
      spin.add(tire);
      const barrel = new THREE.Mesh(barrelOuterGeo, rimMat);
      spin.add(barrel);
      const outerLip = new THREE.Mesh(lipGeo, chromeMat);
      outerLip.position.x = s * 0.165;
      spin.add(outerLip);

      if (!ghost) {
        const rotor = new THREE.Mesh(rotorGeo, rotorMat);
        rotor.position.x = s * 0.075;
        spin.add(rotor);
      }
      const hub = new THREE.Mesh(hubGeo, hubMat);
      spin.add(hub);

      // 10-spoke split Y-spoke forged alloy face
      for (let i = 0; i < 5; i++) {
        const baseAngle = i * ((Math.PI * 2) / 5);
        for (const spread of [-0.14, 0.14]) {
          const arm = new THREE.Group();
          arm.rotation.x = baseAngle + spread;
          const spoke = new THREE.Mesh(spokeGeo, chromeMat);
          spoke.position.set(s * 0.145, 0.15, 0);
          spoke.rotation.x = spread * 0.55;
          arm.add(spoke);
          spin.add(arm);
        }
      }

      const arch = new THREE.Mesh(archGeo, darkTrim);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(s * 1.055, 0.41, z);
      root.add(arch);

      const flare = new THREE.Mesh(flareGeo, paintPartMat);
      flare.rotation.y = Math.PI / 2;
      flare.position.set(s * 1.07, 0.44, z);
      root.add(flare);
    }
  }

  // Police flashing lightbar
  if (isPolice) {
    addBox(root, 1.24, 0.08, 0.30, darkTrim, 0, roofH + 0.08, 0.25);
    const redMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#220004'),
      emissive: new THREE.Color('#ff1424'),
      emissiveIntensity: 8,
      roughness: 0.2,
    });
    const blueMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#001030'),
      emissive: new THREE.Color('#1858ff'),
      emissiveIntensity: 8,
      roughness: 0.2,
    });
    bindTrackUniforms(redMat);
    bindTrackUniforms(blueMat);
    const barGeo = new THREE.BoxGeometry(0.54, 0.16, 0.26);
    const rBar = new THREE.Mesh(barGeo, redMat);
    rBar.position.set(-0.32, roofH + 0.16, 0.25);
    root.add(rBar);
    const bBar = new THREE.Mesh(barGeo, blueMat);
    bBar.position.set(0.32, roofH + 0.16, 0.25);
    root.add(bBar);
    policeBars.push(redMat, blueMat);
  }

  return {
    root,
    bodyMesh,
    paintMaterials,
    wheels,
    frontPivots,
    tailMaterials,
    headMaterials,
    policeBars,
    exhaustZ: rearZ + 0.14,
    setPaint(hex: string) {
      paintMaterials.forEach((pm) => pm.color.set(hex));
    },
  };
}

/**
 * Distinct low-poly 3D traffic silhouettes (SUV, Truck, Coupe) with contact shadows & clearcoat paint.
 */
export function createTrafficVehicle(kind: TrafficKind, paintHex: string): CarRig {
  if (kind === 'coupe') {
    return createDetailedCar({ carId: 'muscle', paintHex, accentHex: '#20242c', withWing: false });
  }

  const root = new THREE.Group();
  const wheels: THREE.Group[] = [];
  const tailMaterials: THREE.MeshStandardMaterial[] = [];
  const headMaterials: THREE.MeshStandardMaterial[] = [];

  addContactShadow(root, 2.7, kind === 'truck' ? 5.9 : 5.4);

  const bodyMat = makeClearcoatPaint(paintHex, false);
  const trimMat = makeMat('#181b22', 'grain');
  const glassMat = makeTintedGlassMat(false);
  const metalMat = makeChromeMat('#c4cbd4', false);

  if (kind === 'suv') {
    addBox(root, 2.02, 0.72, 4.6, bodyMat, 0, 0.72, 0);
    addBox(root, 1.88, 0.72, 3.05, bodyMat, 0, 1.42, 0.28);
    addBox(root, 1.90, 0.50, 2.8, glassMat, 0, 1.44, 0.28);
    addBox(root, 1.96, 0.08, 0.12, metalMat, 0, 1.82, 0.8);
    addBox(root, 1.96, 0.08, 0.12, metalMat, 0, 1.82, -0.3);
  } else {
    addBox(root, 2.06, 0.74, 5.1, bodyMat, 0, 0.72, 0);
    addBox(root, 1.94, 0.72, 1.9, bodyMat, 0, 1.42, -0.65);
    addBox(root, 1.96, 0.50, 1.68, glassMat, 0, 1.44, -0.65);
    addBox(root, 1.82, 0.16, 2.1, trimMat, 0, 1.06, 1.35);
    addBox(root, 0.9, 0.45, 0.85, makeMat('#c89d68', 'grain'), -0.3, 1.24, 1.45);
  }

  const tailMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#220004'),
    emissive: new THREE.Color('#ff1420'),
    emissiveIntensity: 3.8,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eef6ff'),
    emissive: new THREE.Color('#ffecc0'),
    emissiveIntensity: 2.2,
  });
  bindTrackUniforms(tailMat);
  bindTrackUniforms(headMat);
  const zBack = kind === 'truck' ? 2.57 : 2.32;
  const zFront = kind === 'truck' ? -2.57 : -2.32;
  for (const x of [-0.72, 0.72]) {
    addBox(root, 0.34, 0.16, 0.06, tailMat, x, 0.78, zBack);
    addBox(root, 0.36, 0.14, 0.08, headMat, x, 0.72, zFront);
  }
  tailMaterials.push(tailMat);
  headMaterials.push(headMat);

  const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.34, 14);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 10);
  for (const s of [-1, 1]) {
    for (const z of [-1.52, 1.52]) {
      const spin = new THREE.Group();
      spin.position.set(s * 0.98, 0.45, z);
      const t = new THREE.Mesh(wheelGeo, trimMat);
      t.rotation.z = Math.PI / 2;
      const r = new THREE.Mesh(rimGeo, metalMat);
      r.rotation.z = Math.PI / 2;
      spin.add(t, r);
      root.add(spin);
      wheels.push(spin);
    }
  }

  return {
    root,
    paintMaterials: [bodyMat],
    wheels,
    frontPivots: [],
    tailMaterials,
    headMaterials,
    policeBars: [],
    setPaint(hex: string) {
      bodyMat.color.set(hex);
    },
  };
}
