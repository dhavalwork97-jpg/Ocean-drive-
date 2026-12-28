import * as THREE from 'three';
import { bindTrackUniforms } from '../shaders';
import { createCarLiveryMaterial, getMaterial, meterUV, type SurfaceKind } from '../textures';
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

function getLiveryMat(): THREE.MeshStandardMaterial {
  if (!cachedLiveryMat) {
    cachedLiveryMat = createCarLiveryMaterial();
    bindTrackUniforms(cachedLiveryMat);
  }
  return cachedLiveryMat;
}

/**
 * Shared soft radial underbody contact shadow so every car feels firmly planted on the road.
 */
function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 128, 18, 64, 128, 118);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

function addContactShadow(parent: THREE.Object3D, width = 2.65, length = 5.4): void {
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
  });
  bindTrackUniforms(mat);
  const shadow = new THREE.Mesh(geo, mat);
  shadow.position.set(0, 0.032, 0.05);
  parent.add(shadow);
}

/**
 * Glossy clearcoat automotive paint using MeshPhysicalMaterial so sky, sun,
 * neon towers, and streetlights wrap realistically across sculpted body curves.
 */
function makeClearcoatPaint(hex: string, ghost = false): THREE.MeshStandardMaterial {
  if (ghost) {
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
  const pm = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    metalness: 0.42,
    roughness: 0.24,
    clearcoat: 0.92,
    clearcoatRoughness: 0.09,
    reflectivity: 0.95,
  });
  bindTrackUniforms(pm);
  return pm;
}

function makeMat(color: string, kind: SurfaceKind, ghost = false): THREE.MeshStandardMaterial {
  if (ghost) {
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
  const geo = meterUV(new THREE.BoxGeometry(w, h, d), 1.5);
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
  const m = mat.clone();
  m.side = THREE.DoubleSide;
  bindTrackUniforms(m);
  parent.add(new THREE.Mesh(geo, m));
}

function createLicensePlateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fbff';
  g.fillRect(0, 0, 256, 96);
  g.strokeStyle = '#18b7ad';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 88);
  g.fillStyle = '#142d47';
  g.font = 'bold italic 40px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('MIAMI 86', 128, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let cachedPlateTex: THREE.CanvasTexture | null = null;
function getPlateTex(): THREE.CanvasTexture {
  if (!cachedPlateTex) cachedPlateTex = createLicensePlateTexture();
  return cachedPlateTex;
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

  if (!ghost) addContactShadow(root, carId === 'muscle' ? 2.85 : 2.68, 5.5);

  const bodyMat = ghost
    ? makeClearcoatPaint('#2efaff', true)
    : livery && carId === 'wedge'
    ? getLiveryMat()
    : makeClearcoatPaint(paintHex, false);
  if (!ghost && !(livery && carId === 'wedge')) paintMaterials.push(bodyMat);

  const paintPartMat = ghost ? bodyMat : makeClearcoatPaint(paintHex, false);
  if (!ghost) paintMaterials.push(paintPartMat);

  const darkTrim = makeMat('#14171d', 'grain', ghost);
  const darkerTrim = makeMat('#090b10', 'grain', ghost);
  const accentMat = makeClearcoatPaint(accentHex, ghost);
  const glassMat = makeMat('#1e3d59', 'glass', ghost);
  if (!ghost) {
    glassMat.transparent = true;
    glassMat.opacity = 0.68;
  }
  const metalMat = makeMat('#d4dae3', 'metal', ghost);
  const tireMat = makeMat('#16181e', 'tread', ghost);
  const rimMat = makeMat('#393d45', 'metal', ghost);
  const hubMat = makeMat(accentHex, 'metal', ghost);

  // Sculpted side profile per car model
  const wedge = new THREE.Shape();
  const profile: Array<[number, number]> =
    carId === 'muscle'
      ? [
          [-2.28, 0.34],
          [2.32, 0.34],
          [2.32, 0.88],
          [1.0, 0.94],
          [-0.65, 0.95],
          [-2.28, 0.78],
        ]
      : carId === 'rally'
      ? [
          [-2.08, 0.34],
          [2.08, 0.34],
          [2.08, 0.92],
          [0.9, 0.96],
          [-0.6, 0.96],
          [-2.08, 0.70],
        ]
      : [
          [-2.25, 0.34],
          [2.32, 0.32],
          [2.32, 0.50],
          [2.12, 0.90],
          [0.75, 0.92],
          [-0.58, 0.98],
          [-2.18, 0.56],
        ];
  profile.forEach(([z, y], idx) => (idx === 0 ? wedge.moveTo(z, y) : wedge.lineTo(z, y)));
  wedge.closePath();

  const bodyGeo = mapCarUV(
    new THREE.ExtrudeGeometry(wedge, {
      depth: 1.92,
      bevelEnabled: true,
      bevelThickness: 0.085,
      bevelSize: 0.058,
      bevelSegments: 3,
    })
  );

  // Sculpt muscular 3D Coke-bottle body: wide rear haunches, pinched waist, tapered front nose!
  const bp = bodyGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const y = bp.getY(i);
    const z = bp.getZ(i);
    const baseW = carId === 'muscle' ? 1.06 : carId === 'rally' ? 0.99 : 1.02;
    const rearHaunch = Math.exp(-Math.pow((z - 1.38) / 0.78, 2)) * 0.13;
    const frontArch = Math.exp(-Math.pow((z + 1.42) / 0.65, 2)) * 0.065;
    const waistPinch = Math.exp(-Math.pow((z - 0.05) / 0.68, 2)) * -0.055;
    const upperTaper = y > 0.72 ? (carId === 'muscle' ? 0.95 : 0.87) : 1.0;
    const noseTaper = z < -1.45 ? (carId === 'wedge' ? 0.84 : 0.92) : 1.0;
    bp.setX(i, x * (baseW + rearHaunch + frontArch + waistPinch) * upperTaper * noseTaper);
    // Subtle curved crown on the hood and rear deck
    if (y > 0.78) {
      const centerBump = Math.max(0, 1 - Math.abs(x) / 1.0) * 0.03;
      bp.setY(i, y + centerBump);
    }
  }
  bodyGeo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'CarBody';
  root.add(bodyMesh);

  // Car-specific hood & body aero details
  if (carId === 'muscle') {
    addBox(root, 0.62, 0.18, 0.82, darkTrim, 0, 0.96, -1.25);
    for (const sx of [-0.28, 0.28]) {
      addBox(root, 0.16, 0.025, 4.42, accentMat, sx, 0.95, 0.0);
    }
  } else if (carId === 'rally') {
    addBox(root, 0.42, 0.11, 0.44, accentMat, 0, 1.48, 0.1);
    for (const lx of [-0.48, -0.18, 0.18, 0.48]) {
      addBox(root, 0.18, 0.14, 0.12, darkTrim, lx, 0.78, -2.10);
    }
  } else {
    addBox(root, 0.92, 0.04, 0.52, darkTrim, 0, 0.76, -1.35);
  }

  // Sculpted cabin greenhouse + painted A/B/C pillars / flying buttresses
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
      [-0.60, roofH, roofZ0],
      [0.60, roofH, roofZ0],
      [0.62, roofH, roofZ1],
      [-0.62, roofH, roofZ1],
    ],
    glassMat
  );

  // Curved roof cap
  const roofGeo = new THREE.BoxGeometry(1.26, 0.075, roofZ1 - roofZ0 + 0.16, 4, 1, 2);
  const rp = roofGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const rx = rp.getX(i);
    if (rp.getY(i) > 0) rp.setY(i, rp.getY(i) + (1 - Math.abs(rx) / 0.66) * 0.035);
  }
  roofGeo.computeVertexNormals();
  const roofMesh = new THREE.Mesh(roofGeo, isPolice ? darkTrim : paintPartMat);
  roofMesh.position.set(0, roofH + 0.015, (roofZ0 + roofZ1) * 0.5);
  root.add(roofMesh);

  // Real 3D painted A-pillars, B-pillars, and sweeping C-pillar flying buttresses!
  for (const s of [-1, 1]) {
    addPillar(
      root,
      new THREE.Vector3(s * 0.80, 0.93, -0.76),
      new THREE.Vector3(s * 0.59, roofH, roofZ0),
      0.065,
      0.085,
      paintPartMat
    );
    addPillar(
      root,
      new THREE.Vector3(s * 0.83, 0.94, 0.22),
      new THREE.Vector3(s * 0.61, roofH, 0.28),
      0.055,
      0.07,
      darkTrim
    );
    addPillar(
      root,
      new THREE.Vector3(s * 0.81, 0.94, baseRearZ + (carId === 'wedge' ? 0.55 : 0.02)),
      new THREE.Vector3(s * 0.60, roofH, roofZ1),
      0.11,
      0.12,
      paintPartMat
    );
  }

  // Visible cockpit interior (bucket seats, dashboard, console & steering wheel)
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

  // Louvers on wedge
  if (carId === 'wedge') {
    for (let i = 0; i < 5; i++) {
      addBox(root, 1.18, 0.035, 0.095, darkTrim, 0, 0.99, 1.12 + i * 0.17);
    }
  }

  // Side intakes, aerodynamic mirrors, sculpted skirts, rear wing pylons
  const rearZ = carId === 'rally' ? 2.08 : 2.30;
  for (const s of [-1, 1]) {
    addBox(root, 0.11, 0.24, 0.68, darkerTrim, s * 1.03, 0.60, 0.54);
    addPillar(
      root,
      new THREE.Vector3(s * 0.90, 0.95, -0.58),
      new THREE.Vector3(s * 1.14, 1.03, -0.58),
      0.045,
      0.055,
      darkTrim
    );
    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 6), paintPartMat);
    mirrorCap.scale.set(1.25, 0.7, 0.9);
    mirrorCap.position.set(s * 1.16, 1.03, -0.58);
    root.add(mirrorCap);
    addBox(root, 0.12, 0.10, 2.15, darkTrim, s * 1.01, 0.34, 0.02);
    if (withWing) {
      addBox(
        root,
        0.065,
        carId === 'rally' ? 0.54 : 0.32,
        0.18,
        darkTrim,
        s * 0.68,
        carId === 'rally' ? 1.22 : 1.09,
        rearZ - 0.26
      );
    }
  }

  // Cambered 3D Airfoil GT / Rally wing with sculpted endplates
  if (withWing) {
    const wy = carId === 'rally' ? 1.48 : 1.25;
    const wingBlade = addBox(root, 2.06, 0.055, 0.44, darkTrim, 0, wy, rearZ - 0.22);
    wingBlade.rotation.x = 0.09; // downforce angle of attack
    const endplateGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.045, 8);
    endplateGeo.rotateZ(Math.PI / 2);
    for (const s of [-1, 1]) {
      const ep = new THREE.Mesh(endplateGeo, accentMat);
      ep.scale.set(1, 0.62, 1.25);
      ep.position.set(s * 1.04, wy, rearZ - 0.22);
      root.add(ep);
    }
  }

  // Recessed rear fascia housing, sculpted diffuser & quad hollow chrome exhausts
  addBox(root, 1.88, 0.32, 0.10, darkerTrim, 0, 0.78, rearZ - 0.01);
  addBox(root, 1.84, 0.20, 0.26, darkTrim, 0, 0.34, rearZ - 0.08);
  for (const x of [-0.62, -0.31, 0, 0.31, 0.62]) {
    addBox(root, 0.045, 0.22, 0.32, darkerTrim, x, 0.31, rearZ - 0.03);
  }

  // Quad chrome exhausts with dark hollow inner bores
  const outerPipeGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.20, 14);
  const innerBoreGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.21, 12);
  for (const x of [-0.56, -0.40, 0.40, 0.56]) {
    const outer = new THREE.Mesh(outerPipeGeo, metalMat);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(x, 0.43, rearZ + 0.06);
    const inner = new THREE.Mesh(innerBoreGeo, darkerTrim);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(x, 0.43, rearZ + 0.07);
    root.add(outer, inner);
  }

  // Rear license plate
  if (!ghost) {
    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex() });
    bindTrackUniforms(plateMat);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.17), plateMat);
    plate.position.set(0, 0.58, rearZ + 0.055);
    root.add(plate);
  }

  // Front splitter & intake
  const noseZ = carId === 'rally' ? -2.08 : -2.28;
  addBox(root, 1.92, 0.065, 0.36, darkTrim, 0, 0.30, noseZ);
  addBox(root, 1.24, 0.16, 0.10, darkerTrim, 0, 0.41, noseZ);

  // Iconic 3D glowing LED taillight rings (4 circular sculpted lamps!)
  const tailRingGeo = new THREE.TorusGeometry(0.115, 0.028, 8, 16);
  const tailCoreGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.04, 14);
  tailCoreGeo.rotateX(Math.PI / 2);
  const tailBaseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(ghost ? '#19e6ff' : '#260004'),
    emissive: new THREE.Color(ghost ? '#19e6ff' : '#ff0d22'),
    emissiveIntensity: ghost ? 1.8 : 3.4,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
    roughness: 0.16,
  });
  bindTrackUniforms(tailBaseMat);
  for (const x of [-0.68, -0.38, 0.38, 0.68]) {
    const ring = new THREE.Mesh(tailRingGeo, tailBaseMat);
    ring.position.set(x, 0.78, rearZ + 0.055);
    const core = new THREE.Mesh(tailCoreGeo, tailBaseMat);
    core.position.set(x, 0.78, rearZ + 0.045);
    root.add(ring, core);
  }
  tailMaterials.push(tailBaseMat);

  // Glowing dual LED headlights
  const headGeo = new THREE.BoxGeometry(0.38, 0.10, 0.09);
  const headMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eef6ff'),
    emissive: new THREE.Color(ghost ? '#19f0ff' : '#cfe4ff'),
    emissiveIntensity: ghost ? 1.4 : 2.8,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
    roughness: 0.1,
  });
  bindTrackUniforms(headMat);
  for (const x of [-0.62, 0.62]) {
    const h = new THREE.Mesh(headGeo, headMat);
    h.position.set(x, 0.49, noseZ + 0.02);
    root.add(h);
  }
  headMaterials.push(headMat);

  // Wheels with spokes, brake rotors, calipers, tread PBR & sculpted arches
  const tireGeo = meterUV(new THREE.CylinderGeometry(0.41, 0.41, 0.35, 20), 0.85);
  const rimGeo = meterUV(new THREE.CylinderGeometry(0.28, 0.28, 0.37, 14), 1.5);
  const rotorGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14);
  const caliperGeo = new THREE.BoxGeometry(0.12, 0.16, 0.11);
  const hubGeo = meterUV(new THREE.CylinderGeometry(0.085, 0.085, 0.41, 10), 1.5);
  const spokeGeo = new THREE.BoxGeometry(0.39, 0.20, 0.055);
  const archGeo = new THREE.TorusGeometry(0.48, 0.072, 7, 16, Math.PI);
  const flareGeo = new THREE.TorusGeometry(0.52, 0.042, 7, 16, Math.PI);
  const rotorMat = makeMat('#8d949e', 'metal', ghost);
  const caliperMat = makeMat(accentHex === '#15181e' ? '#e02f43' : accentHex, 'paint', ghost);

  for (const s of [-1, 1]) {
    for (const z of [-1.40, 1.36]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 1.04, 0.41, z);
      root.add(pivot);
      if (z < 0) frontPivots.push(pivot);

      if (!ghost) {
        const caliper = new THREE.Mesh(caliperGeo, caliperMat);
        caliper.position.set(s * 0.12, 0.11, -0.15);
        pivot.add(caliper);
      }

      const spin = new THREE.Group();
      pivot.add(spin);
      wheels.push(spin);

      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.rotation.z = Math.PI / 2;
      spin.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.z = Math.PI / 2;
      spin.add(rim);
      if (!ghost) {
        const rotor = new THREE.Mesh(rotorGeo, rotorMat);
        rotor.rotation.z = Math.PI / 2;
        rotor.position.x = s * 0.10;
        spin.add(rotor);
      }
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.rotation.z = Math.PI / 2;
      spin.add(hub);

      for (let i = 0; i < 5; i++) {
        const arm = new THREE.Group();
        arm.rotation.x = i * ((Math.PI * 2) / 5);
        const spoke = new THREE.Mesh(spokeGeo, metalMat);
        spoke.position.set(0, 0.145, 0);
        arm.add(spoke);
        spin.add(arm);
      }

      const arch = new THREE.Mesh(archGeo, darkTrim);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(s * 1.05, 0.41, z);
      root.add(arch);

      const flare = new THREE.Mesh(flareGeo, paintPartMat);
      flare.rotation.y = Math.PI / 2;
      flare.position.set(s * 1.06, 0.44, z);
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
  const glassMat = makeMat('#223b52', 'glass');
  const metalMat = makeMat('#c4cbd4', 'metal');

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
    emissiveIntensity: 5.0,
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
