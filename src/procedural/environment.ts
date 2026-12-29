import * as THREE from 'three';
import { createSeededRandom } from '../config';
import { bindTrackUniforms } from '../shaders';
import { getMaterial, SURFACES } from '../textures';

function appendColoredGeo(
  targetPos: number[],
  targetCol: number[],
  geo: THREE.BufferGeometry,
  color: THREE.Color,
  matrix?: THREE.Matrix4
): void {
  const non = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) non.applyMatrix4(matrix);
  const gp = non.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    targetPos.push(gp.getX(i), gp.getY(i), gp.getZ(i));
    targetCol.push(color.r, color.g, color.b);
  }
  non.dispose();
}

function finalizeColoredGeo(pos: number[], col: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared soft radial ground contact shadow texture for trees, buildings, cabanas & rocks.
 */
let cachedEnvShadowTex: THREE.CanvasTexture | null = null;
export function createEnvContactShadowMaterial(opacity = 0.42): THREE.MeshBasicMaterial {
  if (!cachedEnvShadowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 31);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    grad.addColorStop(t, `rgba(0,0,0,${(0.85 * (Math.exp(-3.2 * t * t) - Math.exp(-3.2)) / (1 - Math.exp(-3.2))).toFixed(3)})`);
  }
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    cachedEnvShadowTex = new THREE.CanvasTexture(c);
  }
  const mat = new THREE.MeshBasicMaterial({
    map: cachedEnvShadowTex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  bindTrackUniforms(mat);
  return mat;
}

/**
 * Horizontal flag/pennant cloth geometry pinned at x = 0 with UV.x running 0 -> 1
 * so applyWindSway({ mode: 'flag' }) flutters it smoothly on the GPU.
 */
export function buildFlagClothGeometry(width = 1.9, height = 1.05): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 6, 2);
  geo.translate(width * 0.5, 0, 0);
  return geo;
}

/* ==========================================================================
   OCEAN COAST — Miami Hotels, Beachfront Structures, Diners, Billboards, Bridges
   ========================================================================== */

export function buildMiamiHotelGeometry(variant = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const bodyHex = ['#f6efe2', '#ffe0d4', '#d8f1ea', '#e8ebff'][variant % 4];
  const trimHex = ['#ff5d8f', '#19d4c4', '#ff9b42', '#9d6dff'][variant % 4];
  const baseCol = new THREE.Color(bodyHex);
  const trimCol = new THREE.Color(trimHex);
  const glassCol = new THREE.Color('#27435e');
  const concreteCol = new THREE.Color('#d2cbc0');

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.Color) => {
    const g = new THREE.BoxGeometry(w, h, d);
    p.set(x, y, z);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, g, c, m);
    g.dispose();
  };

  // Wide lobby podium & entrance awning
  box(11.5, 3.6, 15.0, 0, 1.8, 0, concreteCol);
  box(12.2, 0.55, 7.5, 1.1, 3.55, 0, trimCol);
  // Dark recessed lobby glass front facing road (+X)
  box(0.25, 2.5, 10.6, 5.75, 1.4, 0, glassCol);

  // Main stepped Art-Deco tower
  const floors = 5 + (variant % 3);
  const towerH = floors * 3.1;
  box(9.0, towerH, 12.6, -0.6, 3.6 + towerH * 0.5, 0, baseCol);

  // Recessed balcony bands facing the beach road
  for (let f = 0; f < floors; f++) {
    const by = 4.6 + f * 3.1;
    box(0.55, 1.45, 11.4, 3.9, by, 0, glassCol);
    box(1.15, 0.34, 12.8, 4.15, by - 0.8, 0, concreteCol);
  }

  // Stepped crown & classic Miami vertical racing fin
  box(6.8, 2.9, 8.8, -0.8, 3.6 + towerH + 1.45, 0, baseCol);
  box(7.2, 0.5, 9.2, -0.8, 3.6 + towerH + 2.9, 0, trimCol);
  box(1.2, 6.2, 0.9, 3.2, 3.6 + towerH + 2.4, 0, trimCol);
  box(1.0, 4.8, 0.8, 3.2, 3.6 + towerH + 1.7, 2.2, baseCol);
  box(1.0, 4.8, 0.8, 3.2, 3.6 + towerH + 1.7, -2.2, baseCol);

  return finalizeColoredGeo(pos, col);
}

export function buildBeachfrontCabanaGeometry(variant = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const woodCol = new THREE.Color('#c8a87e');
  const wallCol = new THREE.Color(variant % 2 === 0 ? '#f7f8f5' : '#ffe6a8');
  const roofCol = new THREE.Color(variant % 2 === 0 ? '#18b7ad' : '#ff5a7a');
  const darkCol = new THREE.Color('#274056');

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.Color) => {
    const g = new THREE.BoxGeometry(w, h, d);
    p.set(x, y, z);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, g, c, m);
    g.dispose();
  };

  // Stilts & elevated deck (lifeguard tower / beach kiosk)
  for (const sx of [-1.25, 1.25]) {
    for (const sz of [-1.25, 1.25]) {
      box(0.24, 2.4, 0.24, sx, 1.0, sz, woodCol);
    }
  }
  box(3.4, 0.24, 3.4, 0, 2.2, 0, woodCol);
  // Deck railing
  box(3.4, 0.12, 0.12, 0, 2.95, 1.6, woodCol);
  box(3.4, 0.12, 0.12, 0, 2.95, -1.6, woodCol);
  box(2.5, 2.1, 2.5, 0, 3.35, 0, wallCol);
  box(2.62, 0.85, 2.62, 0, 3.65, 0, darkCol);
  // Pitched pyramid roof
  const roof = new THREE.ConeGeometry(2.55, 1.15, 4);
  roof.rotateY(Math.PI / 4);
  p.set(0, 4.95, 0);
  m.compose(p, q, s);
  appendColoredGeo(pos, col, roof, roofCol, m);
  roof.dispose();
  // Ramp stairs on ocean side
  box(0.85, 0.16, 2.6, 0, 1.05, 2.6, woodCol);

  return finalizeColoredGeo(pos, col);
}

export function buildRoadsideDinerGeometry(variant = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const stuccoCol = new THREE.Color(variant % 2 === 0 ? '#faf2e6' : '#d6f2eb');
  const accentCol = new THREE.Color(variant % 2 === 0 ? '#ff4f87' : '#ff8a2a');
  const roofCol = new THREE.Color('#2c3e50');
  const glassCol = new THREE.Color('#1d3a55');

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.Color) => {
    const g = new THREE.BoxGeometry(w, h, d);
    p.set(x, y, z);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, g, c, m);
    g.dispose();
  };

  box(6.8, 3.8, 12.2, 0, 1.9, 0, stuccoCol);
  box(7.2, 0.45, 12.6, 0, 3.9, 0, roofCol);
  // Wide cantilevered awning canopy facing the road (+X)
  box(2.8, 0.32, 11.4, 4.4, 2.95, 0, accentCol);
  box(0.18, 1.7, 10.6, 3.45, 1.45, 0, glassCol);
  // Rooftop retro sign pedestal
  box(1.4, 1.9, 4.6, 1.8, 5.05, 0, accentCol);
  box(1.5, 1.1, 3.8, 1.8, 5.05, 0, stuccoCol);
  // Outdoor patio deck & planter edge
  box(3.4, 0.22, 11.8, 4.8, 0.11, 0, new THREE.Color('#c8bfb2'));

  return finalizeColoredGeo(pos, col);
}

/**
 * Elevated coastal concrete pedestrian/overpass bridge spanning above Ocean Coast.
 */
export function createCoastalOverpassBridge(halfSpan = 9.2): THREE.Group {
  const g = new THREE.Group();
  const concreteMat = getMaterial('#dce0e6', 'stucco').clone();
  const darkMat = getMaterial('#2b3644', 'metal').clone();
  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#19f0ff'),
    emissive: new THREE.Color('#19f0ff'),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  [concreteMat, darkMat, glowMat].forEach(bindTrackUniforms);

  const deckY = 8.8;
  const deckW = halfSpan * 2 + 4.4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 1.05, 4.8), concreteMat);
  deck.position.set(0, deckY, 0);
  g.add(deck);

  // Side parapet glass/metal railings
  for (const sz of [-2.2, 2.2]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(deckW, 1.15, 0.24), darkMat);
    rail.position.set(0, deckY + 1.0, sz);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(deckW - 1.2, 0.22, 0.18), glowMat);
    strip.position.set(0, deckY - 0.56, sz * 1.02);
    g.add(rail, strip);
  }

  // Tapered support piers on both road edges (clear of 14.0m road & curbs!)
  const pierGeo = new THREE.CylinderGeometry(0.62, 0.88, deckY + 0.4, 8);
  for (const sx of [-halfSpan, halfSpan]) {
    for (const sz of [-1.45, 1.45]) {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(sx, deckY * 0.5 - 0.2, sz);
      g.add(pier);
    }
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 4.6), concreteMat);
    cap.position.set(sx, deckY - 0.8, 0);
    g.add(cap);
  }
  return g;
}

/**
 * Generates crisp retro-modern illuminated highway billboard textures.
 */
export function createBillboardTextures(): THREE.CanvasTexture[] {
  const specs: Array<{ bg1: string; bg2: string; accent: string; title: string; sub: string }> = [
    { bg1: '#0d1430', bg2: '#3f124d', accent: '#ff2a8a', title: 'OCEAN DRIVE', sub: 'SUNSET CIRCUIT · EST. 1986' },
    { bg1: '#062638', bg2: '#0f5f70', accent: '#19f0ff', title: 'TURBO WAVE', sub: 'COASTAL MOTOR CLUB' },
    { bg1: '#2b0f26', bg2: '#8c2b3c', accent: '#ffd23f', title: 'MIAMI SUNSET', sub: 'GRAND PRIX NIGHTS' },
    { bg1: '#1b1138', bg2: '#4e246e', accent: '#3dff9a', title: 'PALM PARADISE', sub: 'OCEANFRONT RESORT' },
  ];

  return specs.map((sp) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, sp.bg1);
    grad.addColorStop(1, sp.bg2);
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);

    // Subtle sunset disc & horizon stripes
    g.fillStyle = sp.accent;
    g.globalAlpha = 0.28;
    g.beginPath();
    g.arc(395, 118, 72, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    for (let y = 165; y < 256; y += 16) {
      g.fillStyle = sp.accent;
      g.globalAlpha = 0.14;
      g.fillRect(0, y, 512, 4);
    }
    g.globalAlpha = 1;

    g.strokeStyle = sp.accent;
    g.lineWidth = 10;
    g.strokeRect(8, 8, 496, 240);

    g.fillStyle = '#ffffff';
    g.font = 'italic 900 54px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(sp.title, 256, 108);

    g.fillStyle = sp.accent;
    g.font = '700 22px system-ui, sans-serif';
    g.fillText(sp.sub, 256, 174);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
}

export function createBillboardMesh(tex: THREE.CanvasTexture): {
  group: THREE.Group;
  faceMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const steelMat = getMaterial('#2a323d', 'metal').clone();
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 1.15,
    roughness: 0.35,
  });
  [steelMat, faceMat].forEach(bindTrackUniforms);

  const postGeo = new THREE.CylinderGeometry(0.2, 0.24, 7.6, 6);
  for (const sx of [-2.4, 2.4]) {
    const post = new THREE.Mesh(postGeo, steelMat);
    post.position.set(sx, 3.6, 0);
    group.add(post);
  }
  const backing = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.9, 0.36), steelMat);
  backing.position.set(0, 7.4, -0.18);
  group.add(backing);

  const face = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 3.55), faceMat);
  face.position.set(0, 7.4, 0.02);
  group.add(face);
  const backFace = face.clone();
  backFace.rotation.y = Math.PI;
  backFace.position.z = -0.38;
  group.add(backFace);

  return { group, faceMat };
}

/* ==========================================================================
   SUNSET CANYON — Mesas, Hoodoos, Saguaros, Agave, Rock Arches, Desert Diner
   ========================================================================== */

export function buildMesaFormationGeometry(seed = 11): THREE.BufferGeometry {
  const rand = createSeededRandom(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const strata = [
    new THREE.Color('#c87e4c'),
    new THREE.Color('#a84d32'),
    new THREE.Color('#8e3927'),
    new THREE.Color('#d4935e'),
  ];

  const tiers = 3 + (seed % 2);
  let y = -0.4;
  let r = rand(4.5, 7.2);
  for (let i = 0; i < tiers; i++) {
    const h = rand(2.6, 4.8);
    const nextR = r * rand(0.68, 0.88);
    const segs = 7 + (i % 2);
    const cyl = new THREE.CylinderGeometry(nextR, r, h, segs);
    p.set(rand(-0.8, 0.8), y + h * 0.5, rand(-0.8, 0.8));
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(0, Math.PI * 2));
    m.compose(p, q, s);
    appendColoredGeo(pos, col, cyl, strata[i % strata.length], m);
    cyl.dispose();
    y += h * 0.88;
    r = nextR * rand(0.9, 1.06);
  }
  return finalizeColoredGeo(pos, col);
}

export function buildSaguaroCactusGeometry(seed = 41): THREE.BufferGeometry {
  const rand = createSeededRandom(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const green = new THREE.Color('#4a7b4c');
  const darkGreen = new THREE.Color('#3b653d');
  const h = rand(3.6, 5.4);
  const r = rand(0.26, 0.34);

  const trunk = new THREE.CylinderGeometry(r * 0.88, r, h, 7);
  p.set(0, h * 0.5 - 0.2, 0);
  m.compose(p, q, s);
  appendColoredGeo(pos, col, trunk, green, m);
  trunk.dispose();

  const cap = new THREE.SphereGeometry(r * 0.9, 7, 5);
  p.set(0, h - 0.22, 0);
  m.compose(p, q, s);
  appendColoredGeo(pos, col, cap, darkGreen, m);
  cap.dispose();

  const armCount = 1 + (seed % 2);
  for (let i = 0; i < armCount; i++) {
    const side = i === 0 ? 1 : -1;
    const armY = h * rand(0.36, 0.58);
    const reach = rand(0.85, 1.2);
    const armH = rand(1.1, 1.85);
    const horiz = new THREE.CylinderGeometry(r * 0.65, r * 0.68, reach, 6);
    horiz.rotateZ(Math.PI / 2);
    p.set(side * (reach * 0.5 + r * 0.3), armY, 0);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, horiz, green, m);
    horiz.dispose();

    const vert = new THREE.CylinderGeometry(r * 0.62, r * 0.68, armH, 6);
    p.set(side * (reach + r * 0.28), armY + armH * 0.45, 0);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, vert, darkGreen, m);
    vert.dispose();
  }

  return finalizeColoredGeo(pos, col);
}

export function buildDesertScrubGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const bladeGeo = new THREE.ConeGeometry(0.24, 1.25, 4);
  const palette = ['#6c8045', '#5d733e', '#849051'];
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2;
    e.set(0.68, yaw, 0, 'YXZ');
    q.setFromEuler(e);
    p.set(Math.sin(yaw) * 0.22, 0.36, Math.cos(yaw) * 0.22);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, bladeGeo, new THREE.Color(palette[i % palette.length]), m);
  }
  bladeGeo.dispose();
  return finalizeColoredGeo(pos, col);
}

export function createCanyonArch(halfWidth = 8.4): THREE.Group {
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ad5234'),
    roughness: 1.0,
    roughnessMap: SURFACES.rock.roughnessMap,
    normalMap: SURFACES.rock.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    flatShading: true,
  });
  bindTrackUniforms(rockMat);

  const arch = new THREE.Mesh(new THREE.TorusGeometry(halfWidth + 2.2, 2.35, 7, 16, Math.PI), rockMat);
  arch.position.y = 0.8;
  g.add(arch);

  // Chunky sandstone abutments framing the arch cleanly outside the canyon road
  const buttressGeo = new THREE.DodecahedronGeometry(3.8, 0);
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(buttressGeo, rockMat);
    b.scale.set(1.2, 2.2, 1.5);
    b.position.set(sx * (halfWidth + 2.8), 2.5, 0);
    g.add(b);
  }
  return g;
}

export function buildDesertStationGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const sandCol = new THREE.Color('#e6d2b5');
  const coralCol = new THREE.Color('#e2613f');
  const steelCol = new THREE.Color('#343942');
  const glassCol = new THREE.Color('#273847');

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.Color) => {
    const g = new THREE.BoxGeometry(w, h, d);
    p.set(x, y, z);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, g, c, m);
    g.dispose();
  };

  // Main adobe shop
  box(5.6, 3.6, 10.2, -1.8, 1.8, 0, sandCol);
  box(5.9, 0.42, 10.6, -1.8, 3.7, 0, coralCol);
  box(0.2, 1.7, 6.2, 1.05, 1.35, 0, glassCol);
  // Flat gas canopy overhang toward the road (+X)
  box(5.4, 0.55, 12.6, 3.2, 4.45, 0, sandCol);
  box(5.6, 0.36, 12.8, 3.2, 4.82, 0, coralCol);
  // Support columns & fuel pump islands
  for (const sz of [-4.2, 0, 4.2]) {
    box(0.32, 4.4, 0.32, 4.6, 2.2, sz, steelCol);
    if (sz !== 0) {
      box(0.65, 1.4, 1.3, 3.2, 0.7, sz, coralCol);
    }
  }
  return finalizeColoredGeo(pos, col);
}

/* ==========================================================================
   ALPINE PASS — Snow-Capped Rocks, Snow Spruce, Timber Chalets, Viaduct Bridge
   ========================================================================== */

export function buildSnowRockGeometry(seed = 71): THREE.BufferGeometry {
  const rand = createSeededRandom(seed);
  const raw = new THREE.DodecahedronGeometry(2.2, 0);
  const posAttr = raw.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const n = 0.8 + rand(0, 0.42);
    posAttr.setXYZ(i, x * n * 1.15, Math.max(-0.5, y * n * 1.25), z * n);
  }
  const geo = raw.index ? raw.toNonIndexed() : raw.clone();
  raw.dispose();
  geo.computeVertexNormals();

  const gp = geo.attributes.position;
  const gn = geo.attributes.normal;
  const colors = new Float32Array(gp.count * 3);
  const cRock = new THREE.Color('#646d78');
  const cDark = new THREE.Color('#474f59');
  const cSnow = new THREE.Color('#e8f1fa');
  const tmp = new THREE.Color();

  for (let i = 0; i < gp.count; i += 3) {
    const ny = (gn.getY(i) + gn.getY(i + 1) + gn.getY(i + 2)) / 3;
    const avgY = (gp.getY(i) + gp.getY(i + 1) + gp.getY(i + 2)) / 3;
    if (ny > 0.56 && avgY > 0.35) tmp.copy(cSnow);
    else if (ny > 0.2) tmp.copy(cRock);
    else tmp.copy(cDark);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmp.r;
      colors[(i + k) * 3 + 1] = tmp.g;
      colors[(i + k) * 3 + 2] = tmp.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function buildSnowPineGeometry(seed = 313, height = 11.4): THREE.BufferGeometry {
  const rand = createSeededRandom(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);

  const trunk = new THREE.CylinderGeometry(0.24, 0.46, height * 0.40, 7);
  p.set(0, height * 0.20 - 0.25, 0);
  m.compose(p, q, s);
  appendColoredGeo(pos, col, trunk, new THREE.Color('#4d3626'), m);
  trunk.dispose();

  const tiers = [
    { y: 0.32, r: 2.85, h: 3.3, c: '#183f2f' },
    { y: 0.52, r: 2.30, h: 2.9, c: '#21543d' },
    { y: 0.70, r: 1.72, h: 2.4, c: '#2c6c50' },
    { y: 0.87, r: 1.12, h: 2.0, c: '#3a7f60' },
  ];
  const snowCol = new THREE.Color('#e8f2fc');
  tiers.forEach((tier, idx) => {
    const yaw = idx * 0.55 + rand(-0.2, 0.2);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const cone = new THREE.ConeGeometry(tier.r, tier.h, 7);
    p.set(0, height * tier.y, 0);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, cone, new THREE.Color(tier.c), m);
    cone.dispose();

    // Crisp snow cap mantle perched on top half of each evergreen tier
    const cap = new THREE.ConeGeometry(tier.r * 0.74, tier.h * 0.46, 7);
    p.set(0, height * tier.y + tier.h * 0.29, 0);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, cap, snowCol, m);
    cap.dispose();
  });
  return finalizeColoredGeo(pos, col);
}

export function buildAlpineChaletGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const stoneCol = new THREE.Color('#777e87');
  const woodCol = new THREE.Color('#7c5234');
  const roofCol = new THREE.Color('#3b4654');
  const snowCol = new THREE.Color('#ecf3fa');

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.Color) => {
    const g = new THREE.BoxGeometry(w, h, d);
    p.set(x, y, z);
    m.compose(p, q, s);
    appendColoredGeo(pos, col, g, c, m);
    g.dispose();
  };

  box(6.4, 2.0, 8.6, 0, 1.0, 0, stoneCol);
  box(6.8, 3.0, 9.0, 0, 3.5, 0, woodCol);
  // Steep snow-laden gable roof
  const roof = new THREE.ConeGeometry(6.6, 3.2, 4);
  roof.rotateY(Math.PI / 4);
  p.set(0, 6.45, 0);
  s.set(0.88, 1.0, 1.15);
  m.compose(p, q, s);
  appendColoredGeo(pos, col, roof, roofCol, m);
  p.set(0, 6.62, 0);
  s.set(0.85, 0.92, 1.12);
  m.compose(p, q, s);
  appendColoredGeo(pos, col, roof, snowCol, m);
  roof.dispose();
  s.set(1, 1, 1);
  // Stone chimney
  box(1.1, 3.6, 1.1, -1.8, 6.4, -2.0, stoneCol);
  return finalizeColoredGeo(pos, col);
}

export function createMountainViaductBridge(halfSpan = 7.4): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getMaterial('#808790', 'rock').clone();
  const snowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#e6eff8'), roughness: 0.92 });
  [stoneMat, snowMat].forEach(bindTrackUniforms);

  const deckY = 9.4;
  const width = halfSpan * 2 + 5.2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 1.35, 5.2), stoneMat);
  deck.position.set(0, deckY, 0);
  g.add(deck);

  const snowCap = new THREE.Mesh(new THREE.BoxGeometry(width, 0.28, 5.3), snowMat);
  snowCap.position.set(0, deckY + 0.8, 0);
  g.add(snowCap);

  const arch = new THREE.Mesh(new THREE.TorusGeometry(halfSpan + 0.6, 0.95, 7, 16, Math.PI), stoneMat);
  arch.position.set(0, 1.8, 0);
  g.add(arch);

  const pierGeo = new THREE.BoxGeometry(2.4, deckY + 0.6, 5.4);
  for (const sx of [-halfSpan, halfSpan]) {
    const pier = new THREE.Mesh(pierGeo, stoneMat);
    pier.position.set(sx, deckY * 0.5 - 0.3, 0);
    g.add(pier);
  }
  return g;
}
