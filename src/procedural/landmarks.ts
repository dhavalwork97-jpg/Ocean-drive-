import * as THREE from 'three';
import { bindTrackUniforms } from '../shaders';
import { getMaterial, SURFACES } from '../textures';

export interface LighthouseRig {
  group: THREE.Group;
  beamPivot: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
}

/**
 * Procedural striped coastal lighthouse with gallery balcony, lantern room,
 * domed roof, and dual rotating light beams.
 */
export function createCoastalLighthouse(): LighthouseRig {
  const group = new THREE.Group();
  group.name = 'CoastalLighthouse';

  const whiteMat = getMaterial('#f4f2ec', 'stucco').clone();
  const redMat = getMaterial('#d93044', 'stucco').clone();
  const rockMat = getMaterial('#7d776f', 'rock').clone();
  const darkMat = getMaterial('#1d242e', 'metal').clone();
  const glassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff7d6'),
    transparent: true,
    opacity: 0.45,
    roughness: 0.1,
    metalness: 0.4,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff6c8'),
    emissive: new THREE.Color('#ffe082'),
    emissiveIntensity: 6.5,
    roughness: 0.1,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffeaa0'),
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  [whiteMat, redMat, rockMat, darkMat, glassMat, beaconMat, beamMat].forEach(bindTrackUniforms);

  // Rocky headland base
  const base = new THREE.Mesh(new THREE.DodecahedronGeometry(6.8, 1), rockMat);
  base.scale.set(1.2, 0.55, 1.2);
  base.position.y = 1.1;
  group.add(base);

  // Striped tapered tower bands
  const bands = [
    { y: 4.5, rBot: 3.1, rTop: 2.75, h: 4.4, mat: whiteMat },
    { y: 8.9, rBot: 2.75, rTop: 2.4, h: 4.4, mat: redMat },
    { y: 13.3, rBot: 2.4, rTop: 2.05, h: 4.4, mat: whiteMat },
    { y: 17.7, rBot: 2.05, rTop: 1.75, h: 4.4, mat: redMat },
  ];
  bands.forEach((b) => {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(b.rTop, b.rBot, b.h, 12), b.mat);
    seg.position.y = b.y;
    group.add(seg);
  });

  // Gallery deck + railing
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.35, 0.55, 12), darkMat);
  deck.position.y = 20.1;
  group.add(deck);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.08, 6, 12), darkMat);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 21.15;
  group.add(rail);

  // Lantern room & glowing beacon core
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 2.8, 10), glassMat);
  lantern.position.y = 21.7;
  group.add(lantern);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 8), beaconMat);
  core.position.y = 21.8;
  group.add(core);

  // Domed cap & finial
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.4, 10), redMat);
  cap.position.y = 24.3;
  group.add(cap);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.6, 6), darkMat);
  spire.position.y = 26.0;
  group.add(spire);

  // Rotating dual light beams
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 21.8;
  const coneGeo = new THREE.ConeGeometry(5.5, 42, 12, 1, true);
  coneGeo.rotateZ(Math.PI / 2);
  coneGeo.translate(21, 0, 0);
  const b1 = new THREE.Mesh(coneGeo, beamMat);
  const b2 = new THREE.Mesh(coneGeo, beamMat);
  b2.rotation.y = Math.PI;
  beamPivot.add(b1, b2);
  group.add(beamPivot);

  return { group, beamPivot, beaconMat };
}

/**
 * Procedural wooden coastal pier jutting over the beach into the ocean.
 */
export function createWoodenPier(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'WoodenPier';

  const woodMat = getMaterial('#9e744f', 'bark').clone();
  const darkWoodMat = getMaterial('#694a31', 'bark').clone();
  const lampMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff2cc'),
    emissive: new THREE.Color('#ffc966'),
    emissiveIntensity: 3.0,
  });
  [woodMat, darkWoodMat, lampMat].forEach(bindTrackUniforms);

  const length = 34;
  const width = 5.4;

  // Plank deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(length, 0.35, width), woodMat);
  deck.position.set(length / 2, 1.15, 0);
  group.add(deck);

  // Pilings & rail posts along both sides
  const pileGeo = new THREE.CylinderGeometry(0.24, 0.28, 3.8, 7);
  const capGeo = new THREE.SphereGeometry(0.16, 6, 5);
  for (let x = 2; x <= length; x += 6.4) {
    for (const z of [-width / 2 + 0.25, width / 2 - 0.25]) {
      const pile = new THREE.Mesh(pileGeo, darkWoodMat);
      pile.position.set(x, 0.15, z);
      group.add(pile);
      if (x === 2 || x >= length - 2) {
        const bulb = new THREE.Mesh(capGeo, lampMat);
        bulb.position.set(x, 2.22, z);
        group.add(bulb);
      }
    }
  }

  // Side timber rails
  const railGeo = new THREE.BoxGeometry(length, 0.14, 0.14);
  for (const z of [-width / 2 + 0.25, width / 2 - 0.25]) {
    const rail = new THREE.Mesh(railGeo, darkWoodMat);
    rail.position.set(length / 2, 1.88, z);
    group.add(rail);
  }

  return group;
}

/**
 * Procedural stone arch mountain tunnel spanning across Alpine Pass.
 */
export function createMountainTunnel(length = 42, halfWidth = 6.6): THREE.Group {
  const group = new THREE.Group();
  group.name = 'MountainTunnel';

  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7078'),
    roughness: 1.0,
    roughnessMap: SURFACES.rock.roughnessMap,
    normalMap: SURFACES.rock.normalMap,
    metalness: 0.0,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const portalMat = getMaterial('#969ba3', 'rock').clone();
  const stripMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffe6b0'),
    emissive: new THREE.Color('#ffc46b'),
    emissiveIntensity: 3.5,
  });
  [rockMat, portalMat, stripMat].forEach(bindTrackUniforms);

  // Curved semi-cylindrical tunnel shell
  const shellGeo = new THREE.CylinderGeometry(halfWidth + 0.8, halfWidth + 0.8, length, 14, 1, true, 0, Math.PI);
  shellGeo.rotateZ(Math.PI / 2);
  shellGeo.rotateY(Math.PI / 2);
  const shell = new THREE.Mesh(shellGeo, rockMat);
  shell.position.y = 0.2;
  group.add(shell);

  // Thick stone portals on both ends
  const archGeo = new THREE.TorusGeometry(halfWidth + 0.65, 1.15, 7, 16, Math.PI);
  for (const z of [-length / 2, length / 2]) {
    const portal = new THREE.Mesh(archGeo, portalMat);
    portal.position.set(0, 0.2, z);
    group.add(portal);
  }

  // Interior overhead amber lighting strip
  const lightGeo = new THREE.BoxGeometry(0.32, 0.14, 3.8);
  for (let z = -length / 2 + 6; z <= length / 2 - 6; z += 9) {
    const strip = new THREE.Mesh(lightGeo, stripMat);
    strip.position.set(0, halfWidth + 0.05, z);
    group.add(strip);
  }

  return group;
}

/**
 * Merged vertex-colored branching deciduous oak tree geometry (trunk + 4 limbs + faceted canopy clusters).
 */
export function buildBranchingTreeGeometry(seed = 505, height = 8.4): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();

  const append = (geo: THREE.BufferGeometry, color: THREE.Color, mat?: THREE.Matrix4) => {
    const non = geo.index ? geo.toNonIndexed() : geo.clone();
    if (mat) non.applyMatrix4(mat);
    const gp = non.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      pos.push(gp.getX(i), gp.getY(i), gp.getZ(i));
      col.push(color.r, color.g, color.b);
    }
    non.dispose();
  };

  const barkCol = new THREE.Color('#664932');
  const leafPalette = ['#2f7a3e', '#3c8f47', '#4ea34d', '#286834'];

  // Main trunk firmly rooted at y = -0.25
  const trunkH = height * 0.46;
  const trunkTopY = trunkH - 0.25;
  const trunk = new THREE.CylinderGeometry(0.28, 0.52, trunkH, 7);
  p.set(0, trunkH * 0.5 - 0.25, 0);
  m.compose(p, new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
  append(trunk, barkCol, m);
  trunk.dispose();

  // 4 outward limbs anchored inside trunk top, oriented exactly along trunk->tip vector
  const UP = new THREE.Vector3(0, 1, 0);
  const start = new THREE.Vector3(0, trunkTopY - 0.35, 0);
  const puffGeo = new THREE.DodecahedronGeometry(1.65, 0);
  const unitCyl = new THREE.CylinderGeometry(0.14, 0.24, 1.0, 6);

  for (let i = 0; i < 4; i++) {
    const yaw = (i / 4) * Math.PI * 2 + (seed % 7) * 0.2;
    const branchLen = height * (0.30 + (i % 2) * 0.04);
    const spread = 0.62 + (i % 2) * 0.12;
    const dir = new THREE.Vector3(
      Math.cos(yaw) * Math.sin(spread),
      Math.cos(spread),
      Math.sin(yaw) * Math.sin(spread)
    ).normalize();

    const mid = start.clone().addScaledVector(dir, branchLen * 0.5);

    q.setFromUnitVectors(UP, dir);
    s.set(1, branchLen, 1);
    m.compose(mid, q, s);
    append(unitCyl, barkCol, m);

    // Foliage cluster anchored right at the branch tip (sunk slightly onto the limb)
    const leafAnchor = start.clone().addScaledVector(dir, branchLen * 0.88);
    s.set(1.22, 0.92, 1.16);
    q.setFromEuler(new THREE.Euler(i * 0.4, yaw, 0));
    m.compose(leafAnchor, q, s);
    append(puffGeo, new THREE.Color(leafPalette[i % leafPalette.length]), m);
  }
  unitCyl.dispose();

  // Full central canopy crown overlapping the trunk top and all 4 limbs
  p.set(0, trunkTopY + 1.55, 0);
  s.set(1.62, 1.15, 1.55);
  m.compose(p, new THREE.Quaternion(), s);
  append(puffGeo, new THREE.Color(leafPalette[2]), m);
  puffGeo.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  merged.computeVertexNormals();
  return merged;
}
