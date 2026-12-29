import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrackScenery } from './world';

const CHUNK = 60;

/** Merges small static meshes (lamps, towers) by material and track chunk to cut draw calls. */
export function batchStatics(world: TrackScenery): void {
  const buckets = new Map<string, THREE.Mesh[]>();
  const size = new THREE.Vector3();
  for (const c of world.group.children) {
    if (!(c instanceof THREE.Mesh) || c instanceof THREE.InstancedMesh) continue;
    if (c.name || c.children.length || Array.isArray(c.material) || c.material.transparent) continue;
    c.geometry.computeBoundingBox();
    if (c.geometry.boundingBox!.getSize(size).multiply(c.scale).length() > 60) continue; // strips, hills, ocean
    const attrs = Object.keys(c.geometry.attributes).sort().join();
    const key = `${c.material.uuid}|${attrs}|${!!c.geometry.index}|${Math.floor(-c.position.z / CHUNK)}`;
    buckets.set(key, [...(buckets.get(key) ?? []), c]);
  }
  for (const [key, list] of buckets) {
    if (list.length < 2) continue;
    const geo = mergeGeometries(
      list.map((m) => {
        m.updateMatrix();
        return m.geometry.clone().applyMatrix4(m.matrix);
      })
    );
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, list[0].material);
    mesh.frustumCulled = false;
    world.group.remove(...list);
    world.group.add(mesh);
    world.landmarks.push({ d: (Number(key.split('|')[3]) + 0.5) * CHUNK, obj: mesh });
  }
}
