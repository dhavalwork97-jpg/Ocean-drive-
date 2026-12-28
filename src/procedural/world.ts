import * as THREE from 'three';
import { createSeededRandom, TRACK_LEN } from '../config';
import { applyWorldUV, bindTrackUniforms } from '../shaders';
import { getMaterial, SURFACES } from '../textures';
import type { BoostPadDef, RaceModeDef } from '../types';
import { createCoastalOcean, type OceanSystem } from './ocean';
import { createTerrainRidge } from './terrain';
import {
  buildBranchingTreeGeometry,
  createCoastalLighthouse,
  createMountainTunnel,
  createWoodenPier,
  type LighthouseRig,
} from './landmarks';
import {
  buildCoastalBushGeometry,
  buildMergedPalmGeometry,
  buildMergedPineGeometry,
} from './trees';

interface Chunk {
  mesh: THREE.InstancedMesh;
  n: number;
}

export interface TrackScenery {
  group: THREE.Group;
  chunks: Chunk[];
  strips: THREE.Mesh[];
  ocean?: OceanSystem;
  lighthouses?: LighthouseRig[];
  lampMaterials: THREE.MeshStandardMaterial[];
  neonMaterials: THREE.MeshStandardMaterial[];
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
  };

  builder(put);

  const chunks: Chunk[] = [];
  const dummy = new THREE.Object3D();

  for (const [key, list] of buckets) {
    const [nStr, shape, color] = key.split('|');
    const geo = geometries[shape];
    if (!geo) continue;

    const isVertexColored = Boolean(geo.attributes.color);
    const mat = isVertexColored
      ? new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.84,
          metalness: 0.0,
          side: shape.startsWith('palm') ? THREE.DoubleSide : THREE.FrontSide,
          flatShading: true,
        })
      : applyWorldUV(getMaterial(color, 'grain').clone(), 1.5);
    if (isVertexColored) bindTrackUniforms(mat);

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
    emissiveIntensity: 1.85,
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

function attachGates(group: THREE.Group, halfWidth: number): { gateGroup: THREE.Group; rebuildGates: (mode: RaceModeDef) => void } {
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

export function createCoastalWorld(boostPads: BoostPadDef[]): TrackScenery {
  const rand = createSeededRandom(1986);
  const maxD = 3850;
  const geometries: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(0.5, 1, 7),
    rock: new THREE.DodecahedronGeometry(0.5, 0),
    roof: new THREE.ConeGeometry(0.75, 1, 4).rotateY(Math.PI / 4),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    // 3 distinct procedural palm tree silhouettes
    palm0: buildMergedPalmGeometry(101, 7.6),
    palm1: buildMergedPalmGeometry(211, 9.2),
    palm2: buildMergedPalmGeometry(317, 6.4),
    bush: buildCoastalBushGeometry(),
  };

  const { group, chunks } = buildInstancedTrack(geometries, (put) => {
    for (let d = -20; d < maxD; d += 4) {
      for (const s of [-1, 1]) {
        put('box', '#ffffff', s * 6.4, 0.02, d, 0.16, 0.02, 3.6);
      }
      put('box', '#cfc2ae', 8.2, 0.45, d, 0.75, 0.9, 3.9);
      if (d % 16 === 0) {
        put('box', '#ffda55', 0, 0.02, d, 0.16, 0.02, 4.2);
      }
    }

    // Multiple palm variants along Ocean Drive
    for (let d = -12; d < maxD; d += rand(11, 16)) {
      const rightX = rand(10.0, 12.8);
      const rScale = rand(0.84, 1.16);
      const rVar = `palm${Math.floor(rand(0, 3))}`;
      put(rVar, '#ffffff', rightX, -0.05, d, rScale, rScale, rScale, rand(-0.45, 0.45) + Math.PI);

      if (rand() < 0.78) {
        const leftX = -rand(9.0, 11.2);
        const lScale = rand(0.82, 1.2);
        const lVar = `palm${Math.floor(rand(0, 3))}`;
        put(lVar, '#ffffff', leftX, -0.05, d + rand(2, 6), lScale, lScale, lScale, rand(-0.5, 0.5));
      }
    }

    // Flowering coastal shrubs
    for (let d = 0; d < maxD; d += rand(7, 13)) {
      const bs = rand(0.75, 1.25);
      put('bush', '#ffffff', -rand(8.2, 9.6), -0.05, d, bs, bs, bs, rand(0, Math.PI * 2));
      if (rand() < 0.5) {
        const bs2 = rand(0.7, 1.1);
        put('bush', '#ffffff', rand(9.2, 10.6), -0.05, d + 2, bs2, bs2, bs2, rand(0, Math.PI * 2));
      }
    }

    // Pastel Art-Deco coastal villas & beach umbrellas
    const villaColors = ['#f9f3e8', '#ffd5c2', '#c8f0e4', '#d8e4ff', '#ffe8a8'];
    const roofColors = ['#e0702a', '#d94d6a', '#19a7a0', '#f4a33b'];
    for (let d = 18; d < maxD; d += rand(28, 38)) {
      const vx = -rand(14.5, 18.0);
      const vh = rand(4.5, 8.2);
      const vd = rand(7.5, 11.0);
      put('box', villaColors[Math.floor(rand(0, villaColors.length))], vx, vh / 2, d, 6.2, vh, vd);
      put('roof', roofColors[Math.floor(rand(0, roofColors.length))], vx, vh + 0.9, d, 7.2, 1.8, vd + 1.2);
      put('box', '#263a52', vx + 3.15, vh * 0.62, d, 0.12, 1.3, vd * 0.65);
    }

    for (let d = 0; d < maxD; d += rand(12, 19)) {
      const ux = rand(12.6, 17.2);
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
  for (let d = 40; d < maxD; d += 95) {
    const tx = -rand(34, 48);
    const tw = rand(10, 16);
    const th = rand(18, 36);
    const td = rand(12, 20);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), towerMat);
    tower.position.set(tx, th / 2 - 0.5, -d);
    group.add(tower);
    const nMat = neonMaterials[Math.floor(rand(0, neonMaterials.length))];
    const crownStrip = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.5, 0.6, td + 0.5), nMat);
    crownStrip.position.set(tx, th - 0.6, -d);
    const vertStrip = new THREE.Mesh(new THREE.BoxGeometry(0.45, th * 0.72, 0.45), nMat);
    vertStrip.position.set(tx + tw / 2 + 0.2, th * 0.48, -d);
    group.add(crownStrip, vertStrip);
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
    makeBendableStrip(16.0, '#edd59f', 15.8, -0.62),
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
  }
  for (const d of [140, 760, 1680, 2850]) {
    const pier = createWoodenPier();
    pier.position.set(16.5, -0.4, -d);
    group.add(pier);
  }

  const boostMeshes = buildBoostPadMeshes(boostPads);
  boostMeshes.forEach((m) => group.add(m));

  const { gateGroup, rebuildGates } = attachGates(group, 7.1);

  return { group, chunks, strips, ocean, lighthouses, lampMaterials, neonMaterials, boostMeshes, gateGroup, rebuildGates };
}

export function createMountainWorld(boostPads: BoostPadDef[]): TrackScenery {
  const rand = createSeededRandom(4096);
  const maxD = 3850;
  const geometries: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    rock: new THREE.DodecahedronGeometry(0.5, 0),
    // 3 distinct alpine pine variants
    pine0: buildMergedPineGeometry(202, 10.5),
    pine1: buildMergedPineGeometry(307, 13.0),
    pine2: buildMergedPineGeometry(419, 8.6),
    oak: buildBranchingTreeGeometry(505, 8.8),
    bush: buildCoastalBushGeometry(),
  };

  const { group, chunks } = buildInstancedTrack(geometries, (put) => {
    for (let d = -20; d < maxD; d += 4.8) {
      for (const s of [-1, 1]) {
        const x = s * rand(7.8, 25);
        const sc = rand(0.75, 1.32);
        const pv = rand() < 0.22 ? 'oak' : `pine${Math.floor(rand(0, 3))}`;
        put(pv, '#ffffff', x, -0.1, d + rand(-1, 1), sc, sc, sc, rand(0, Math.PI * 2));
        if (rand() < 0.4) {
          put(
            'rock',
            rand() < 0.5 ? '#556b48' : '#737a7e',
            s * rand(6.4, 9.2),
            0.3,
            d + rand(-1, 1),
            rand(0.8, 1.9),
            rand(0.5, 1.2),
            rand(0.8, 1.9)
          );
        }
      }
    }

    for (let d = 0; d < maxD; d += 4) {
      for (const s of [-1, 1]) {
        put('box', '#6e5c47', s * 5.9, 0.5, d, 0.14, 1.0, 0.14);
        put('box', '#7c8287', s * 5.9, 0.82, d + 2, 0.05, 0.08, 4.0);
        put('box', '#7c8287', s * 5.9, 0.48, d + 2, 0.05, 0.08, 4.0);
        if (d % 20 === 0) {
          put('box', '#f2f4f7', s * 5.4, 0.5, d, 0.14, 1.0, 0.10);
        }
      }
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
    const x = side * 6.5;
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
    makeBendableStrip(120, '#304a2d', 0, -0.18),
  ];
  strips.forEach((s) => group.add(s));

  const leftMountains = createTerrainRidge({
    side: -1,
    width: 165,
    length: TRACK_LEN,
    startX: -94,
    maxHeight: 68,
    alpine: true,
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
    segsX: 12,
    segsZ: 210,
  });
  bindTrackUniforms(leftMountains.material as THREE.Material);
  bindTrackUniforms(rightMountains.material as THREE.Material);
  group.add(leftMountains, rightMountains);

  const boostMeshes = buildBoostPadMeshes(boostPads);
  boostMeshes.forEach((m) => group.add(m));

  // Stone arch mountain tunnels with glowing interior light strips
  for (const d of [480, 1460, 2520]) {
    const tunnel = createMountainTunnel(44, 6.4);
    tunnel.position.set(0, 0, -d);
    group.add(tunnel);
  }

  const { gateGroup, rebuildGates } = attachGates(group, 6.2);

  return { group, chunks, strips, lampMaterials, neonMaterials: [], boostMeshes, gateGroup, rebuildGates };
}
