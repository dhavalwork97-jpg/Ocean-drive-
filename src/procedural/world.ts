import * as THREE from 'three';
import { createSeededRandom, TRACK_LEN } from '../config';
import { applyWindSway, applyWorldUV, bindTrackUniforms } from '../shaders';
import { getMaterial, SURFACES } from '../textures';
import type { BoostPadDef, RaceModeDef } from '../types';
import {
  buildAlpineChaletGeometry,
  buildBeachfrontCabanaGeometry,
  buildDesertScrubGeometry,
  buildDesertStationGeometry,
  buildFlagClothGeometry,
  buildMesaFormationGeometry,
  buildMiamiHotelGeometry,
  buildRoadsideDinerGeometry,
  buildSaguaroCactusGeometry,
  buildSnowPineGeometry,
  buildSnowRockGeometry,
  createBillboardMesh,
  createBillboardTextures,
  createCanyonArch,
  createCoastalOverpassBridge,
  createEnvContactShadowMaterial,
  createMountainViaductBridge,
} from './environment';
import {
  buildBranchingTreeGeometry,
  createCoastalLighthouse,
  createMountainTunnel,
  createWoodenPier,
  type LighthouseRig,
} from './landmarks';
import { createCoastalOcean, type OceanSystem } from './ocean';
import { createTerrainRidge } from './terrain';
import {
  buildCoastalBushGeometry,
  buildMergedPalmGeometry,
  buildMergedPineGeometry,
} from './trees';

interface Chunk {
  mesh: THREE.InstancedMesh;
  n: number;
}

export interface CulledLandmark {
  d: number;
  obj: THREE.Object3D;
}

export interface TrackScenery {
  group: THREE.Group;
  chunks: Chunk[];
  landmarks: CulledLandmark[];
  strips: THREE.Mesh[];
  ocean?: OceanSystem;
  lighthouses?: LighthouseRig[];
  lampMaterials: THREE.MeshStandardMaterial[];
  neonMaterials: THREE.MeshStandardMaterial[];
  billboardMaterials: THREE.MeshStandardMaterial[];
  boostMeshes: THREE.Mesh[];
  gateGroup: THREE.Group;
  rebuildGates: (mode: RaceModeDef) => void;
}

interface Placement {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry?: number;
  rz?: number;
}

function makeBendableStrip(
  width: number,
  color: string,
  x: number,
  y: number,
  length = TRACK_LEN
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(width, 0.12, length, 1, 1, 700);
  const mat = applyWorldUV(getMaterial(color, 'grain').clone(), SURFACES.grain.tile);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, -length / 2 + 180);
  mesh.frustumCulled = false;
  return mesh;
}

// Grass tufts and pebbles along both verges, on their own seed so the layout stays the same
function addGroundDetail(
  geometries: Record<string, THREE.BufferGeometry>,
  put: (shape: string, color: string, x: number, y: number, d: number, sx: number, sy: number, sz: number, ry?: number) => void
): void {
  const keys = Object.keys(geometries);
  const theme = keys.includes('palm0') ? 'coast' : keys.some((k) => k.startsWith('snow')) ? 'alpine' : 'canyon';
  // Per side [pebble from, to, pebble height, tuft from, to, ground height], matching each world's strips
  const verge = {
    coast: [[7.3, 8.6, -0.04, 16, 20, -0.12], [8, 11, -0.56, 8, 13, -0.56]],
    canyon: [[6.5, 8.4, -0.02, 8.8, 12.8, -0.16], [6.5, 8.4, -0.02, 8.8, 12.8, -0.16]],
    alpine: [[5.3, 6.1, -0.01, 6.4, 10.4, -0.12], [5.3, 6.1, -0.01, 6.4, 10.4, -0.12]],
  }[theme];
  const [tufts, stones] = {
    coast: [['#7f9a46', '#b0a558'], ['#8f877a', '#cdbb94']],
    canyon: [['#a8904f', '#7d7a43'], ['#9c5c3e', '#c08a62']],
    alpine: [['#5f7355', '#8c9678'], ['#7c828a', '#dfe6ee']],
  }[theme];
  geometries.tuft = new THREE.ConeGeometry(0.5, 1, 3);
  geometries.pebble = new THREE.DodecahedronGeometry(0.5, 0);
  const rand = createSeededRandom(555);
  for (let d = -20; d < 3850; d += 0.9) {
    for (const [i, s] of [-1, 1].entries()) {
      const [from, to, py, tuftFrom, tuftTo, ground] = verge[i];
      const p = rand(0.07, 0.22);
      put('pebble', stones[rand(0, 1) < 0.5 ? 0 : 1], s * rand(from, to), py + p * 0.2, d + rand(0, 0.9), p, p * 0.6, p, rand(0, 3));
      const h = rand(0.18, 0.6);
      put('tuft', tufts[rand(0, 1) < 0.5 ? 0 : 1], s * rand(tuftFrom, tuftTo), ground + h * 0.5, d + rand(0, 0.9), rand(0.14, 0.34), h, rand(0.14, 0.34), rand(0, 3));
    }
  }
}

function buildInstancedTrack(
  geometries: Record<string, THREE.BufferGeometry>,
  builder: (
    put: (
      shape: string,
      color: string,
      x: number,
      y: number,
      d: number,
      sx: number,
      sy: number,
      sz: number,
      ry?: number,
      rz?: number
    ) => void
  ) => void
): { group: THREE.Group; chunks: Chunk[] } {
  const group = new THREE.Group();
  const buckets = new Map<string, Placement[]>();

  const put = (
    shape: string,
    color: string,
    x: number,
    y: number,
    d: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0,
    rz = 0
  ) => {
    const key = `${(d / 200) | 0}|${shape}|${color}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push({ x, y, z: -d, sx, sy, sz, ry, rz });
    // Trees, cacti and rocks also throw a long shadow away from the sun
    if (shape === 'shadow' && sx < 6 && ry === 0) {
      put('shadow', color, x + sx * 0.5, y + 0.004, d - sz * 0.65, sx * 0.8, 1, sz * 2.3, 0.66);
    }
  };

  builder(put);
  addGroundDetail(geometries, put);

  const chunks: Chunk[] = [];
  const dummy = new THREE.Object3D();
  const shadowMat = createEnvContactShadowMaterial(0.42);
  const matCache = new Map<string, THREE.Material>();

  for (const [key, list] of buckets) {
    const [nStr, shape, color] = key.split('|');
    const geo = geometries[shape];
    if (!geo) continue;

    let mat = matCache.get(`${shape}|${color}`);
    if (!mat) {
      if (shape === 'shadow') {
        mat = shadowMat;
      } else if (shape === 'flag') {
        const fm = new THREE.MeshStandardMaterial({
          color: new THREE.Color(color),
          emissive: new THREE.Color(color),
          emissiveIntensity: 0.25,
          roughness: 0.65,
          side: THREE.DoubleSide,
        });
        applyWindSway(fm, { mode: 'flag', amp: 0.28, freq: 5.4 });
        mat = fm;
      } else if (geo.attributes.color) {
        const isPalm = shape.startsWith('palm');
        const isTree = isPalm || shape.startsWith('pine') || shape.startsWith('snowpine') || shape === 'oak';
        const isRock = shape.startsWith('mesa') || shape.startsWith('snowrock');
        const vm = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: isRock ? 0.94 : 0.84,
          metalness: 0.0,
          side: isPalm ? THREE.DoubleSide : THREE.FrontSide,
          flatShading: true,
        });
        if (isPalm) {
          applyWindSway(vm, { mode: 'tree', heightMin: 2.0, amp: 0.42, freq: 1.9 });
        } else if (isTree) {
          applyWindSway(vm, { mode: 'tree', heightMin: 3.4, amp: 0.12, freq: 1.25 });
        } else {
          bindTrackUniforms(vm);
        }
        mat = vm;
      } else {
        mat = applyWorldUV(getMaterial(color, 'grain').clone(), 1.5);
      }
      matCache.set(`${shape}|${color}`, mat);
    }

    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.rotation.set(0, p.ry ?? 0, p.rz ?? 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.name = shape;
    group.add(mesh);
    chunks.push({ mesh, n: Number(nStr) });
  }

  return { group, chunks };
}

function buildGateArch(d: number, halfWidth: number, bannerHex: string, labelHex = '#ffffff'): THREE.Group {
  const g = new THREE.Group();
  const postMat = getMaterial('#eef2f6', 'metal').clone();
  bindTrackUniforms(postMat);
  const postGeo = new THREE.BoxGeometry(0.42, 6.8, 0.42);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(s * halfWidth, 3.4, -d);
    g.add(post);
  }
  const bannerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bannerHex),
    emissive: new THREE.Color(bannerHex),
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  bindTrackUniforms(bannerMat);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.5, 0.82, 0.45), bannerMat);
  banner.position.set(0, 6.5, -d);
  g.add(banner);

  const checkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(labelHex),
    emissive: new THREE.Color(labelHex),
    emissiveIntensity: 0.25,
  });
  bindTrackUniforms(checkMat);
  const count = 8;
  const step = (halfWidth * 1.8) / count;
  for (let i = 0; i < count; i++) {
    if (i % 2 === 0) continue;
    const sq = new THREE.Mesh(new THREE.BoxGeometry(step, 0.34, 0.50), checkMat);
    sq.position.set(-halfWidth * 0.9 + (i + 0.5) * step, 6.5, -d);
    g.add(sq);
  }
  return g;
}

function buildBoostPadMeshes(pads: BoostPadDef[]): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  const padGeo = new THREE.PlaneGeometry(1, 1);
  padGeo.rotateX(-Math.PI / 2);

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#061a24';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#19f0ff';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const y = 60 + i * 74;
    ctx.beginPath();
    ctx.moveTo(22, y + 32);
    ctx.lineTo(64, y - 16);
    ctx.lineTo(106, y + 32);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color('#2efaff').multiplyScalar(1.8),
    transparent: true,
    opacity: 0.92,
  });
  bindTrackUniforms(mat);

  for (const pad of pads) {
    const m = new THREE.Mesh(padGeo, mat);
    m.position.set(pad.x, 0.045, -pad.d);
    m.scale.set(pad.width, 1, pad.length);
    m.frustumCulled = false;
    meshes.push(m);
  }
  return meshes;
}

function attachGates(
  group: THREE.Group,
  halfWidth: number
): { gateGroup: THREE.Group; rebuildGates: (mode: RaceModeDef) => void } {
  const gateGroup = new THREE.Group();
  group.add(gateGroup);
  const rebuildGates = (mode: RaceModeDef) => {
    while (gateGroup.children.length) {
      gateGroup.remove(gateGroup.children[0]);
    }
    gateGroup.add(buildGateArch(12, halfWidth, '#19e6ff', '#0b1829'));
    if (mode.id === 'sprint') {
      gateGroup.add(buildGateArch(mode.totalDistance * 0.25, halfWidth, '#ffd23f', '#142030'));
      gateGroup.add(buildGateArch(mode.totalDistance * 0.5, halfWidth, '#ff7a1f', '#142030'));
      gateGroup.add(buildGateArch(mode.totalDistance * 0.75, halfWidth, '#b44dff', '#142030'));
      gateGroup.add(buildGateArch(mode.totalDistance, halfWidth, '#ff2a8a', '#ffffff'));
    } else {
      gateGroup.add(buildGateArch(mode.lapLength * 0.5, halfWidth, '#ffd23f', '#142030'));
      gateGroup.add(buildGateArch(mode.lapLength, halfWidth, '#19e6ff', '#ffffff'));
      gateGroup.add(buildGateArch(mode.lapLength * 1.5, halfWidth, '#ff7a1f', '#142030'));
      gateGroup.add(buildGateArch(mode.totalDistance, halfWidth, '#ff2a8a', '#ffffff'));
    }
  };
  return { gateGroup, rebuildGates };
}

let sharedBillboardTextures: THREE.CanvasTexture[] | null = null;
function getBillboardTextures(): THREE.CanvasTexture[] {
  if (!sharedBillboardTextures) sharedBillboardTextures = createBillboardTextures();
  return sharedBillboardTextures;
}

/* ==========================================================================
   1) OCEAN COAST — Miami Hotels, Palms (Wind), Diners, Cabanas, Billboards, Bridges
   ========================================================================== */

export function createCoastalWorld(boostPads: BoostPadDef[]): TrackScenery {
  const rand = createSeededRandom(1986);
  const maxD = 3850;
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);

  const geometries: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(0.5, 1, 7),
    rock: new THREE.DodecahedronGeometry(0.5, 0),
    roof: new THREE.ConeGeometry(0.75, 1, 4).rotateY(Math.PI / 4),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    shadow: shadowGeo,
    flag: buildFlagClothGeometry(1.9, 0.95),
    // 4 distinct wind-reactive procedural palm variants
    palm0: buildMergedPalmGeometry(101, 7.6),
    palm1: buildMergedPalmGeometry(211, 9.4),
    palm2: buildMergedPalmGeometry(317, 6.4),
    palm3: buildMergedPalmGeometry(409, 10.6),
    bush: buildCoastalBushGeometry(),
    // Miami hotels, beachfront cabanas & roadside diners
    hotel0: buildMiamiHotelGeometry(0),
    hotel1: buildMiamiHotelGeometry(1),
    hotel2: buildMiamiHotelGeometry(2),
    hotel3: buildMiamiHotelGeometry(3),
    cabana0: buildBeachfrontCabanaGeometry(0),
    cabana1: buildBeachfrontCabanaGeometry(1),
    diner0: buildRoadsideDinerGeometry(0),
    diner1: buildRoadsideDinerGeometry(1),
  };

  const flagPalette = ['#ff2a8a', '#19f0ff', '#ffd23f', '#3dff9a'];
  const landmarks: CulledLandmark[] = [];
  const billboardMaterials: THREE.MeshStandardMaterial[] = [];

  const { group, chunks } = buildInstancedTrack(geometries, (put) => {
    for (let d = -20; d < maxD; d += 4) {
      for (const s of [-1, 1]) {
        put('box', '#ffffff', s * 6.4, 0.02, d, 0.16, 0.02, 3.6);
      }
      put('box', '#cfc2ae', 8.2, 0.16, d, 0.5, 0.32, 3.9);
      if (d % 16 === 0) {
        put('box', '#ffda55', 0, 0.02, d, 0.16, 0.02, 4.2);
      }
    }

    // Wind-reactive palm trees with contact shadows (4 distinct silhouettes)
    for (let d = -12; d < maxD; d += rand(10, 15)) {
      const rightX = rand(10.0, 13.0);
      const rScale = rand(0.84, 1.18);
      const rVar = `palm${Math.floor(rand(0, 4))}`;
      put(rVar, '#ffffff', rightX, -0.05, d, rScale, rScale, rScale, rand(-0.55, 0.55) + Math.PI);
      put('shadow', '#000000', rightX, 0.03, d, 3.6 * rScale, 1, 3.6 * rScale);

      if (rand() < 0.82) {
        const leftX = -rand(9.2, 11.4);
        const lScale = rand(0.82, 1.22);
        const lVar = `palm${Math.floor(rand(0, 4))}`;
        const ld = d + rand(2, 6);
        put(lVar, '#ffffff', leftX, -0.05, ld, lScale, lScale, lScale, rand(-0.55, 0.55));
        put('shadow', '#000000', leftX, 0.03, ld, 3.6 * lScale, 1, 3.6 * lScale);
      }
    }

    // Animated coastal flags & sponsor banners along the boardwalk
    for (let d = 16; d < maxD; d += 54) {
      const side = (d / 54) % 2 < 1 ? 1 : -1;
      const fx = side * 8.95;
      const fc = flagPalette[Math.floor(rand(0, flagPalette.length))];
      put('cyl', '#cfd6de', fx, 2.2, d, 0.1, 4.5, 0.1);
      put('flag', fc, fx, 3.9, d, 1.0, 1.0, 1.0, side > 0 ? Math.PI : 0);
    }

    // Flowering coastal shrubs
    for (let d = 0; d < maxD; d += rand(6, 12)) {
      const bs = rand(0.75, 1.28);
      put('bush', '#ffffff', -rand(8.2, 9.6), -0.05, d, bs, bs, bs, rand(0, Math.PI * 2));
      if (rand() < 0.52) {
        const bs2 = rand(0.7, 1.12);
        put('bush', '#ffffff', rand(9.2, 10.8), -0.05, d + 2, bs2, bs2, bs2, rand(0, Math.PI * 2));
      }
    }

    // Miami Art-Deco stepped beachfront hotels alternating with roadside diners & villas
    const villaColors = ['#f9f3e8', '#ffd5c2', '#c8f0e4', '#d8e4ff', '#ffe8a8'];
    const roofColors = ['#e0702a', '#d94d6a', '#19a7a0', '#f4a33b'];
    for (let d = 24; d < maxD; d += rand(32, 46)) {
      const roll = rand();
      if (roll < 0.38) {
        const hx = -rand(19.0, 23.0);
        const hs = rand(0.9, 1.25);
        put(`hotel${Math.floor(rand(0, 4))}`, '#ffffff', hx, -0.1, d, hs, hs * rand(0.95, 1.3), hs);
        put('shadow', '#000000', hx, 0.03, d, 14 * hs, 1, 18 * hs);
      } else if (roll < 0.68) {
        const dx = -rand(15.5, 18.2);
        put(`diner${Math.floor(rand(0, 2))}`, '#ffffff', dx, -0.05, d, 1, 1, 1);
        put('shadow', '#000000', dx + 1.4, 0.03, d, 11.5, 1, 14);
      } else {
        const vx = -rand(14.5, 18.0);
        const vh = rand(4.5, 8.2);
        const vd = rand(7.5, 11.0);
        put('box', villaColors[Math.floor(rand(0, villaColors.length))], vx, vh / 2, d, 6.2, vh, vd);
        put('roof', roofColors[Math.floor(rand(0, roofColors.length))], vx, vh + 0.9, d, 7.2, 1.8, vd + 1.2);
        put('box', '#263a52', vx + 3.15, vh * 0.62, d, 0.12, 1.3, vd * 0.65);
      }
    }

    // Beachfront lifeguard towers / cabanas & umbrellas
    for (let d = 48; d < maxD; d += rand(90, 145)) {
      const cx = rand(11.6, 13.2);
      put(`cabana${Math.floor(rand(0, 2))}`, '#ffffff', cx, -0.5, d, 1.0, 1.0, 1.0, rand(-0.2, 0.2));
      put('shadow', '#000000', cx, -0.52, d, 5.2, 1, 5.2);
    }

    for (let d = 0; d < maxD; d += rand(12, 19)) {
      const ux = rand(10.5, 14.0);
      put('cyl', '#f4f4f4', ux, 0.85, d, 0.08, 1.9, 0.08);
      put('cone', roofColors[Math.floor(rand(0, roofColors.length))], ux, 1.95, d, 2.3, 0.6, 2.3);
    }

    for (let d = -10; d < maxD; d += rand(11, 18)) {
      put('rock', '#9c866d', -rand(11.0, 14.0), 0.35, d, rand(1.4, 2.8), rand(0.9, 1.8), rand(1.4, 2.6));
    }
  });

  // Miami Neon Art-Deco Skyline strips (glow vibrantly in Night mode!)
  const neonPalette = ['#ff2a8a', '#19f0ff', '#b44dff', '#ff7a1f', '#3dff9a'];
  const neonMaterials: THREE.MeshStandardMaterial[] = neonPalette.map((hex) => {
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      emissive: new THREE.Color(hex),
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    bindTrackUniforms(m);
    return m;
  });
  const towerMat = getMaterial('#1f2838', 'stucco').clone();
  bindTrackUniforms(towerMat);
  for (let d = 40; d < maxD; d += 92) {
    const tx = -rand(38, 54);
    const tw = rand(11, 17);
    const th = rand(22, 42);
    const td = rand(12, 22);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), towerMat);
    tower.position.set(tx, th / 2 - 0.5, -d);
    group.add(tower);
    const nMat = neonMaterials[Math.floor(rand(0, neonMaterials.length))];
    const crownStrip = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.5, 0.65, td + 0.5), nMat);
    crownStrip.position.set(tx, th - 0.6, -d);
    const vertStrip = new THREE.Mesh(new THREE.BoxGeometry(0.48, th * 0.76, 0.48), nMat);
    vertStrip.position.set(tx + tw / 2 + 0.22, th * 0.48, -d);
    group.add(crownStrip, vertStrip);
  }

  // Elevated coastal pedestrian / highway overpass bridges
  for (const d of [680, 1840, 2940]) {
    const br = createCoastalOverpassBridge(9.4);
    br.position.set(0, 0, -d);
    group.add(br);
    landmarks.push({ d, obj: br });
  }

  // Illuminated roadside billboards
  const bbTextures = getBillboardTextures();
  let bbIdx = 0;
  for (let d = 220; d < maxD; d += 340) {
    const side = bbIdx % 2 === 0 ? -1 : 1;
    const bb = createBillboardMesh(bbTextures[bbIdx % bbTextures.length]);
    bb.group.position.set(side * 12.2, 0, -d);
    bb.group.rotation.y = side > 0 ? -0.28 : 0.28;
    group.add(bb.group);
    billboardMaterials.push(bb.faceMat);
    landmarks.push({ d, obj: bb.group });
    bbIdx++;
  }

  // Street lamps
  const lampMaterials: THREE.MeshStandardMaterial[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 5.4, 6);
  const armGeo = new THREE.BoxGeometry(1.4, 0.1, 0.12);
  const bulbGeo = new THREE.SphereGeometry(0.28, 8, 6);
  const poleMat = getMaterial('#2d3e4e', 'metal').clone();
  bindTrackUniforms(poleMat);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff2d0'),
    emissive: new THREE.Color('#ffd27a'),
    emissiveIntensity: 3.5,
  });
  bindTrackUniforms(bulbMat);
  lampMaterials.push(bulbMat);

  for (let d = 20; d < maxD; d += 40) {
    const side = (d / 40) % 2 === 0 ? -1 : 1;
    const x = side * 8.1;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, 2.7, -d);
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(x - side * 0.65, 5.3, -d);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(x - side * 1.25, 5.15, -d);
    group.add(pole, arm, bulb);
  }

  const strips: THREE.Mesh[] = [
    makeBendableStrip(4.6, '#d8c2a8', -9.2, -0.10),
    makeBendableStrip(7.2, '#edd59f', 11.4, -0.62),
    makeBendableStrip(140.0, '#6a9152', -86, -0.18),
  ];
  strips.forEach((s) => group.add(s));

  const coastalHills = createTerrainRidge({
    side: -1,
    width: 150,
    length: TRACK_LEN,
    startX: -94,
    maxHeight: 44,
    alpine: false,
    palette: 'coast',
    segsX: 12,
    segsZ: 210,
  });
  bindTrackUniforms(coastalHills.material as THREE.Material);
  group.add(coastalHills);

  const farHeadland = createTerrainRidge({
    side: 1,
    width: 130,
    length: TRACK_LEN,
    startX: 255,
    maxHeight: 54,
    alpine: false,
    palette: 'coast',
    segsX: 8,
    segsZ: 140,
  });
  bindTrackUniforms(farHeadland.material as THREE.Material);
  group.add(farHeadland);

  const ocean = createCoastalOcean(TRACK_LEN);
  bindTrackUniforms(ocean.mesh.material as THREE.Material);
  bindTrackUniforms(ocean.foam.material as THREE.Material);
  group.add(ocean.mesh, ocean.foam);

  // Coastal landmarks: Striped Lighthouses with rotating beams & Wooden Piers
  const lighthouses: LighthouseRig[] = [];
  for (const d of [320, 1280, 2380]) {
    const lh = createCoastalLighthouse();
    lh.group.position.set(22, -0.5, -d);
    group.add(lh.group);
    lighthouses.push(lh);
    landmarks.push({ d, obj: lh.group });
  }
  for (const d of [140, 760, 1680, 2850]) {
    const pier = createWoodenPier();
    pier.position.set(16.5, -0.4, -d);
    group.add(pier);
    landmarks.push({ d, obj: pier });
  }

  const boostMeshes = buildBoostPadMeshes(boostPads);
  boostMeshes.forEach((m) => group.add(m));

  const { gateGroup, rebuildGates } = attachGates(group, 7.1);

  return {
    group,
    chunks,
    landmarks,
    strips,
    ocean,
    lighthouses,
    lampMaterials,
    neonMaterials,
    billboardMaterials,
    boostMeshes,
    gateGroup,
    rebuildGates,
  };
}

/* ==========================================================================
   2) SUNSET CANYON — Mesas, Canyon Walls, Saguaros, Rock Arches, Desert Stations
   ========================================================================== */

export function createCanyonWorld(boostPads: BoostPadDef[]): TrackScenery {
  const rand = createSeededRandom(3141);
  const maxD = 3850;
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);

  const geometries: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    shadow: shadowGeo,
    flag: buildFlagClothGeometry(1.85, 0.9),
    mesa0: buildMesaFormationGeometry(11),
    mesa1: buildMesaFormationGeometry(23),
    mesa2: buildMesaFormationGeometry(37),
    cactus0: buildSaguaroCactusGeometry(41),
    cactus1: buildSaguaroCactusGeometry(59),
    cactus2: buildSaguaroCactusGeometry(73),
    scrub: buildDesertScrubGeometry(),
    station: buildDesertStationGeometry(),
    rock: new THREE.DodecahedronGeometry(0.65, 0),
  };

  const flagPalette = ['#ff7a1f', '#ffd23f', '#ff3d6e'];
  const landmarks: CulledLandmark[] = [];
  const billboardMaterials: THREE.MeshStandardMaterial[] = [];

  const { group, chunks } = buildInstancedTrack(geometries, (put) => {
    // Low desert roadside timber fence rails
    for (let d = 0; d < maxD; d += 5) {
      for (const s of [-1, 1]) {
        put('box', '#6e4e35', s * 6.8, 0.45, d, 0.16, 0.9, 0.16);
        put('box', '#9c7858', s * 6.8, 0.72, d + 2.5, 0.08, 0.1, 5.0);
      }
      if (d % 16 === 0) {
        put('box', '#ffd25a', 0, 0.02, d, 0.16, 0.02, 4.0);
      }
    }

    // Layered mesa / hoodoo rock formations framing both sides
    for (let d = 10; d < maxD; d += rand(28, 44)) {
      for (const s of [-1, 1]) {
        if (rand() < 0.78) {
          const mx = s * rand(17.5, 29.0);
          const ms = rand(0.9, 1.55);
          put(`mesa${Math.floor(rand(0, 3))}`, '#ffffff', mx, -0.2, d + rand(-6, 6), ms, ms * rand(0.85, 1.35), ms, rand(0, Math.PI * 2));
        }
      }
    }

    // Desert vegetation: Saguaro cacti & agave scrub clusters with contact shadows
    for (let d = -10; d < maxD; d += rand(8, 15)) {
      for (const s of [-1, 1]) {
        if (rand() < 0.72) {
          const cx = s * rand(9.0, 16.5);
          const cs = rand(0.75, 1.25);
          const cd = d + rand(-2, 3);
          put(`cactus${Math.floor(rand(0, 3))}`, '#ffffff', cx, -0.05, cd, cs, cs, cs, rand(0, Math.PI * 2));
          put('shadow', '#000000', cx, 0.03, cd, 2.2 * cs, 1, 2.2 * cs);
        }
        if (rand() < 0.85) {
          const sx = s * rand(7.8, 14.0);
          const ss = rand(0.7, 1.45);
          put('scrub', '#ffffff', sx, -0.05, d + rand(-2, 4), ss, ss, ss, rand(0, Math.PI * 2));
        }
        if (rand() < 0.5) {
          put('rock', '#9c5c3e', s * rand(7.6, 13.5), 0.25, d + rand(-3, 3), rand(1.1, 2.6), rand(0.6, 1.4), rand(1.1, 2.5));
        }
      }
    }

    // Roadside desert service stations / canyon diners
    for (let d = 160; d < maxD; d += rand(320, 440)) {
      const side = rand() < 0.5 ? -1 : 1;
      put('station', '#ffffff', side * 14.8, -0.05, d, 1.0, 1.0, 1.0, side > 0 ? Math.PI : 0);
      put('shadow', '#000000', side * 14.2, 0.03, d, 13, 1, 15);
    }

    // Fluttering desert canyon pennants
    for (let d = 32; d < maxD; d += 76) {
      const side = (d / 76) % 2 < 1 ? -1 : 1;
      const fx = side * 7.6;
      put('cyl', '#5a4a3f', fx, 2.0, d, 0.09, 4.1, 0.09);
      put('flag', flagPalette[Math.floor(rand(0, flagPalette.length))], fx, 3.6, d, 1, 1, 1, side > 0 ? Math.PI : 0);
    }
  });

  // Natural towering sandstone rock arches spanning over Sunset Canyon
  for (const d of [560, 1620, 2740]) {
    const arch = createCanyonArch(8.6);
    arch.position.set(0, 0, -d);
    group.add(arch);
    landmarks.push({ d, obj: arch });
  }

  // Desert highway billboards
  const bbTextures = getBillboardTextures();
  let bbIdx = 1;
  for (let d = 290; d < maxD; d += 440) {
    const side = bbIdx % 2 === 0 ? -1 : 1;
    const bb = createBillboardMesh(bbTextures[bbIdx % bbTextures.length]);
    bb.group.position.set(side * 11.4, 0, -d);
    bb.group.rotation.y = side > 0 ? -0.3 : 0.3;
    group.add(bb.group);
    billboardMaterials.push(bb.faceMat);
    landmarks.push({ d, obj: bb.group });
    bbIdx++;
  }

  // Warm amber desert road lamps
  const lampMaterials: THREE.MeshStandardMaterial[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 5.2, 6);
  const armGeo = new THREE.BoxGeometry(1.0, 0.09, 0.1);
  const bulbGeo = new THREE.SphereGeometry(0.26, 8, 6);
  const poleMat = getMaterial('#3d322c', 'metal').clone();
  bindTrackUniforms(poleMat);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffebc2'),
    emissive: new THREE.Color('#ff9d42'),
    emissiveIntensity: 3.5,
  });
  bindTrackUniforms(bulbMat);
  lampMaterials.push(bulbMat);

  for (let d = 24; d < maxD; d += 48) {
    const side = (d / 48) % 2 === 0 ? -1 : 1;
    const x = side * 7.4;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, 2.6, -d);
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(x - side * 0.45, 5.15, -d);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(x - side * 0.85, 5.0, -d);
    group.add(pole, arm, bulb);
  }

  // Canyon ground & sandy dirt shoulders aligned cleanly outside 12.4m road
  const strips: THREE.Mesh[] = [
    makeBendableStrip(2.8, '#c99c6d', -7.2, -0.08),
    makeBendableStrip(2.8, '#c99c6d', 7.2, -0.08),
    makeBendableStrip(180, '#b8764a', 0, -0.22),
  ];
  strips.forEach((s) => group.add(s));

  // Primary terraced red-rock canyon walls
  const leftWall = createTerrainRidge({
    side: -1,
    width: 145,
    length: TRACK_LEN,
    startX: -88,
    maxHeight: 54,
    alpine: false,
    palette: 'canyon',
    segsX: 12,
    segsZ: 210,
  });
  const rightWall = createTerrainRidge({
    side: 1,
    width: 145,
    length: TRACK_LEN,
    startX: 88,
    maxHeight: 58,
    alpine: false,
    palette: 'canyon',
    segsX: 12,
    segsZ: 210,
  });
  // Layered distant atmospheric mountain silhouettes behind the canyon walls
  const farLeft = createTerrainRidge({
    side: -1,
    width: 140,
    length: TRACK_LEN,
    startX: -225,
    maxHeight: 112,
    alpine: false,
    palette: 'canyon',
    segsX: 6,
    segsZ: 120,
  });
  const farRight = createTerrainRidge({
    side: 1,
    width: 140,
    length: TRACK_LEN,
    startX: 225,
    maxHeight: 108,
    alpine: false,
    palette: 'canyon',
    segsX: 6,
    segsZ: 120,
  });
  [leftWall, rightWall, farLeft, farRight].forEach((m) => bindTrackUniforms(m.material as THREE.Material));
  group.add(leftWall, rightWall, farLeft, farRight);

  const boostMeshes = buildBoostPadMeshes(boostPads);
  boostMeshes.forEach((m) => group.add(m));

  const { gateGroup, rebuildGates } = attachGates(group, 6.6);

  return {
    group,
    chunks,
    landmarks,
    strips,
    lampMaterials,
    neonMaterials: [],
    billboardMaterials,
    boostMeshes,
    gateGroup,
    rebuildGates,
  };
}

/* ==========================================================================
   3) ALPINE PASS — Dense Pines + Snow Spruce, Snow Rocks, Chalets, Viaducts, Tunnels
   ========================================================================== */

export function createMountainWorld(boostPads: BoostPadDef[]): TrackScenery {
  const rand = createSeededRandom(4096);
  const maxD = 3850;
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);

  const geometries: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    rock: new THREE.DodecahedronGeometry(0.5, 0),
    shadow: shadowGeo,
    flag: buildFlagClothGeometry(1.75, 0.85),
    // 6 distinct alpine tree variants (3 green pines, 2 snow-dusted spruce, 1 branching oak)
    pine0: buildMergedPineGeometry(202, 10.5),
    pine1: buildMergedPineGeometry(307, 13.0),
    pine2: buildMergedPineGeometry(419, 8.6),
    snowpine0: buildSnowPineGeometry(521, 11.4),
    snowpine1: buildSnowPineGeometry(613, 13.8),
    oak: buildBranchingTreeGeometry(505, 8.8),
    // 3 snow-capped granite rock formations & timber mountain chalets
    snowrock0: buildSnowRockGeometry(71),
    snowrock1: buildSnowRockGeometry(89),
    snowrock2: buildSnowRockGeometry(103),
    chalet: buildAlpineChaletGeometry(),
    bush: buildCoastalBushGeometry(),
  };

  const flagPalette = ['#ff2a8a', '#19f0ff', '#ffffff'];
  const landmarks: CulledLandmark[] = [];

  const { group, chunks } = buildInstancedTrack(geometries, (put) => {
    // Dense layered pine + snow-spruce forest
    for (let d = -20; d < maxD; d += 4.2) {
      for (const s of [-1, 1]) {
        const x = s * rand(7.8, 28);
        const sc = rand(0.75, 1.38);
        const roll = rand();
        const pv =
          roll < 0.34
            ? `snowpine${Math.floor(rand(0, 2))}`
            : roll < 0.86
            ? `pine${Math.floor(rand(0, 3))}`
            : 'oak';
        const td = d + rand(-1.2, 1.2);
        put(pv, '#ffffff', x, -0.1, td, sc, sc, sc, rand(0, Math.PI * 2));
        if (Math.abs(x) < 13.5) {
          put('shadow', '#000000', x, 0.03, td, 4.0 * sc, 1, 4.0 * sc);
        }
        if (rand() < 0.45) {
          put(
            `snowrock${Math.floor(rand(0, 3))}`,
            '#ffffff',
            s * rand(11.0, 20.0),
            0.25,
            d + rand(-1.5, 1.5),
            rand(0.45, 0.9),
            rand(0.4, 0.8),
            rand(0.45, 0.9),
            rand(0, Math.PI * 2)
          );
        }
      }
    }

    // Alpine timber chalets nestled on slopes
    for (let d = 140; d < maxD; d += rand(240, 340)) {
      const side = rand() < 0.5 ? -1 : 1;
      const cx = side * rand(15.5, 19.5);
      put('chalet', '#ffffff', cx, -0.1, d, 1.1, 1.1, 1.1, side > 0 ? Math.PI : 0);
      put('shadow', '#000000', cx, 0.03, d, 10.5, 1, 12.5);
    }

    // Roadside guardrails & reflective snow delineator posts (clear outside ±5.65m gravel shoulders!)
    for (let d = 0; d < maxD; d += 4) {
      for (const s of [-1, 1]) {
        put('box', '#6e5c47', s * 6.05, 0.5, d, 0.14, 1.0, 0.14);
        put('box', '#7c8287', s * 6.05, 0.82, d + 2, 0.05, 0.08, 4.0);
        put('box', '#7c8287', s * 6.05, 0.48, d + 2, 0.05, 0.08, 4.0);
        if (d % 20 === 0) {
          put('box', '#f2f4f7', s * 5.75, 0.5, d, 0.14, 1.0, 0.10);
        }
      }
    }

    // Fluttering alpine racing banners
    for (let d = 40; d < maxD; d += 84) {
      const side = (d / 84) % 2 < 1 ? -1 : 1;
      const fx = side * 6.65;
      put('cyl', '#3e4650', fx, 2.0, d, 0.08, 4.1, 0.08);
      put('flag', flagPalette[Math.floor(rand(0, flagPalette.length))], fx, 3.6, d, 1, 1, 1, side > 0 ? Math.PI : 0);
    }

    for (let d = 0; d < maxD; d += 8) {
      put('box', '#d6b032', 0, 0.02, d, 0.16, 0.02, 4.0);
    }
  });

  const lampMaterials: THREE.MeshStandardMaterial[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 5.2, 6);
  const armGeo = new THREE.BoxGeometry(0.75, 0.08, 0.1);
  const bulbGeo = new THREE.SphereGeometry(0.24, 8, 6);
  const poleMat = getMaterial('#2a313a', 'metal').clone();
  bindTrackUniforms(poleMat);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffeccc'),
    emissive: new THREE.Color('#ffb860'),
    emissiveIntensity: 3.5,
  });
  bindTrackUniforms(bulbMat);
  lampMaterials.push(bulbMat);

  for (let d = 24; d < maxD; d += 48) {
    const side = (d / 48) % 2 === 0 ? -1 : 1;
    const x = side * 6.6;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, 2.6, -d);
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(x - side * 0.32, 5.18, -d);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(x - side * 0.55, 5.05, -d);
    group.add(pole, arm, bulb);
  }

  const strips: THREE.Mesh[] = [
    makeBendableStrip(1.1, '#a89474', -5.65, -0.07),
    makeBendableStrip(1.1, '#a89474', 5.65, -0.07),
    makeBendableStrip(120, '#d5e0e8', 0, -0.18),
  ];
  strips.forEach((s) => group.add(s));

  const leftMountains = createTerrainRidge({
    side: -1,
    width: 165,
    length: TRACK_LEN,
    startX: -94,
    maxHeight: 68,
    alpine: true,
    palette: 'alpine',
    segsX: 12,
    segsZ: 210,
  });
  const rightMountains = createTerrainRidge({
    side: 1,
    width: 165,
    length: TRACK_LEN,
    startX: 94,
    maxHeight: 64,
    alpine: true,
    palette: 'alpine',
    segsX: 12,
    segsZ: 210,
  });
  bindTrackUniforms(leftMountains.material as THREE.Material);
  bindTrackUniforms(rightMountains.material as THREE.Material);
  group.add(leftMountains, rightMountains);

  // Distant snow peaks layered behind the near ridges
  for (const side of [-1, 1] as const) {
    const peaks = createTerrainRidge({
      side, width: 140, length: TRACK_LEN, startX: side * 210,
      maxHeight: 135, alpine: true, palette: 'alpine', segsX: 6, segsZ: 100,
    });
    bindTrackUniforms(peaks.material as THREE.Material);
    group.add(peaks);
  }

  const boostMeshes = buildBoostPadMeshes(boostPads);
  boostMeshes.forEach((m) => group.add(m));

  // Stone arch mountain tunnels with glowing interior light strips
  for (const d of [480, 1460, 2520]) {
    const tunnel = createMountainTunnel(44, 6.4);
    tunnel.position.set(0, 0, -d);
    group.add(tunnel);
    landmarks.push({ d, obj: tunnel });
  }

  // Stone-arch alpine viaduct bridges spanning above the pass
  for (const d of [980, 2040, 3120]) {
    const br = createMountainViaductBridge(7.6);
    br.position.set(0, 0, -d);
    group.add(br);
    landmarks.push({ d, obj: br });
  }

  const { gateGroup, rebuildGates } = attachGates(group, 6.2);

  return {
    group,
    chunks,
    landmarks,
    strips,
    lampMaterials,
    neonMaterials: [],
    billboardMaterials: [],
    boostMeshes,
    gateGroup,
    rebuildGates,
  };
}
