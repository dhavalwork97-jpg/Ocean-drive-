import * as THREE from 'three';
import { SURFACES } from '../textures';

function ridgeNoise(x: number, z: number): number {
  const a = Math.sin(z * 0.017 + x * 0.03) * 0.5 + 0.5;
  const b = Math.cos(z * 0.043 - x * 0.05) * 0.5 + 0.5;
  const c = Math.sin(z * 0.095 + x * 0.11) * 0.5 + 0.5;
  return a * 0.55 + b * 0.30 + c * 0.15;
}

/**
 * Generates a faceted low-poly coastal ridge strip with vertex colors
 * (sand -> coastal grass -> warm rock -> alpine peak/snow).
 */
export function createTerrainRidge(opts: {
  side: -1 | 1;
  width: number;
  length: number;
  startX: number;
  maxHeight: number;
  alpine: boolean;
  palette?: 'coast' | 'canyon' | 'alpine';
  segsX?: number;
  segsZ?: number;
}): THREE.Mesh {
  const segsX = opts.segsX ?? 12;
  const segsZ = opts.segsZ ?? 220;
  const palette = opts.palette ?? (opts.alpine ? 'alpine' : 'coast');

  const baseGeo = new THREE.PlaneGeometry(opts.width, opts.length, segsX, segsZ);
  baseGeo.rotateX(-Math.PI / 2);

  const pos = baseGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const localX = pos.getX(i); // -width/2 .. +width/2
    const z = pos.getZ(i);
    // 0 near road, 1 far away from road
    const u =
      opts.side < 0
        ? (opts.width * 0.5 - localX) / opts.width
        : (localX + opts.width * 0.5) / opts.width;

    const n = ridgeNoise(localX + opts.startX, z);
    const n2 = ridgeNoise(localX * 1.9, z * 2.1 + 77);
    const edgeFade = Math.min(1, Math.max(0, u * (palette === 'canyon' ? 2.2 : 1.8)));
    const ridgeCurve = Math.pow(edgeFade, palette === 'canyon' ? 0.92 : palette === 'alpine' ? 1.35 : 1.55);
    let y = ridgeCurve * (opts.maxHeight * (0.42 + n * 0.72) + (n2 - 0.5) * 6.5) - 0.55;
    if (palette === 'canyon') {
      // Stepped sedimentary mesa terraces for unmistakable canyon walls
      const terrace = Math.floor((y + 4) / 7.5) * 7.5 - 4;
      y = y * 0.52 + terrace * 0.48;
    }
    pos.setY(i, Math.max(-0.6, y));
  }

  // Convert to non-indexed for crisp faceted low-poly shading
  const geo = baseGeo.toNonIndexed();
  baseGeo.dispose();
  geo.computeVertexNormals();

  const fPos = geo.attributes.position;
  const fNorm = geo.attributes.normal;
  const colors = new Float32Array(fPos.count * 3);

  const cSand = new THREE.Color('#dfc28c');
  const cGrass = new THREE.Color(palette === 'alpine' ? '#2e5938' : '#5f8f4e');
  const cScrub = new THREE.Color(palette === 'alpine' ? '#3f573d' : '#7b8a52');
  const cRock = new THREE.Color(palette === 'alpine' ? '#6c737d' : '#9c8369');
  const cSnow = new THREE.Color('#e6eef5');

  const cCanDust = new THREE.Color('#d29a6a');
  const cCanOchre = new THREE.Color('#c26e44');
  const cCanTerra = new THREE.Color('#9e442c');
  const cCanRim = new THREE.Color('#7a3022');
  const cCanPale = new THREE.Color('#dfae7f');
  const tmp = new THREE.Color();

  for (let i = 0; i < fPos.count; i += 3) {
    const avgY = (fPos.getY(i) + fPos.getY(i + 1) + fPos.getY(i + 2)) / 3;
    const avgNy = (fNorm.getY(i) + fNorm.getY(i + 1) + fNorm.getY(i + 2)) / 3;
    const t = Math.max(0, Math.min(1, avgY / opts.maxHeight));

    if (palette === 'alpine') {
      if (t < 0.14) tmp.copy(cGrass);
      else if (t < 0.42) tmp.copy(cGrass).lerp(cScrub, (t - 0.14) / 0.28);
      else if (t < 0.72) tmp.copy(cScrub).lerp(cRock, (t - 0.42) / 0.30);
      else tmp.copy(cRock).lerp(cSnow, Math.min(1, (t - 0.72) / 0.22));
      if (avgNy < 0.68) tmp.lerp(cRock, 0.55);
    } else if (palette === 'canyon') {
      // Horizontal sedimentary strata bands + warm mesa tops
      const band = Math.sin(avgY * 0.48) * 0.5 + 0.5;
      if (t < 0.12) tmp.copy(cCanDust).lerp(cCanOchre, t / 0.12);
      else if (t < 0.55) tmp.copy(cCanOchre).lerp(cCanTerra, band * 0.85);
      else tmp.copy(cCanTerra).lerp(cCanRim, (t - 0.55) / 0.45);
      if (avgNy > 0.78 && t > 0.28) tmp.lerp(cCanPale, 0.45);
    } else {
      if (t < 0.08) tmp.copy(cSand);
      else if (t < 0.32) tmp.copy(cSand).lerp(cGrass, (t - 0.08) / 0.24);
      else if (t < 0.65) tmp.copy(cGrass).lerp(cRock, (t - 0.32) / 0.33);
      else tmp.copy(cRock).lerp(new THREE.Color('#b59f87'), (t - 0.65) / 0.35);
      if (avgNy < 0.72) tmp.lerp(cRock, 0.48);
    }

    // Subtle per-triangle brightness variation for crisp low-poly craft
    const jitter = 0.94 + (((i * 17) % 13) / 13) * 0.12;
    tmp.multiplyScalar(jitter);

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmp.r;
      colors[(i + k) * 3 + 1] = tmp.g;
      colors[(i + k) * 3 + 2] = tmp.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1.0,
    roughnessMap: SURFACES.rock.roughnessMap,
    normalMap: SURFACES.rock.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    metalness: 0.0,
    flatShading: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(opts.startX, 0, -opts.length * 0.5 + 180);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Compact standalone coastal hill chunk with vertex colors for GLB export.
 */
export function createCoastalHillSample(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CoastalHill';

  const baseGeo = new THREE.PlaneGeometry(34, 34, 14, 14);
  baseGeo.rotateX(-Math.PI / 2);
  const pos = baseGeo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.hypot(x, z);
    const dome = Math.max(0, 1 - dist / 17.5);
    const detail = ridgeNoise(x * 3.1, z * 3.1) * 2.8;
    pos.setY(i, Math.pow(dome, 1.35) * 10.5 + dome * detail);
  }

  const geo = baseGeo.toNonIndexed();
  baseGeo.dispose();
  geo.computeVertexNormals();

  const fPos = geo.attributes.position;
  const colors = new Float32Array(fPos.count * 3);
  const cSand = new THREE.Color('#dfc28c');
  const cGrass = new THREE.Color('#5f9650');
  const cRock = new THREE.Color('#8f7e6a');
  const cPeak = new THREE.Color('#dce6f0');
  const tmp = new THREE.Color();

  for (let i = 0; i < fPos.count; i += 3) {
    const y = (fPos.getY(i) + fPos.getY(i + 1) + fPos.getY(i + 2)) / 3;
    if (y < 1.2) tmp.copy(cSand);
    else if (y < 5.0) tmp.copy(cSand).lerp(cGrass, (y - 1.2) / 3.8);
    else if (y < 9.2) tmp.copy(cGrass).lerp(cRock, (y - 5.0) / 4.2);
    else tmp.copy(cRock).lerp(cPeak, Math.min(1, (y - 9.2) / 3.2));

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmp.r;
      colors[(i + k) * 3 + 1] = tmp.g;
      colors[(i + k) * 3 + 2] = tmp.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
    })
  );
  group.add(mesh);
  return group;
}
