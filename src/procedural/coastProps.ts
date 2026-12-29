import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bindTrackUniforms } from '../shaders';
import type { TrackScenery } from './world';

const wheels: THREE.Object3D[] = [];

/** Places the Blender-made Ferris wheel piers and sailboats (tools/make_props.py). */
export function addCoastProps(world: TrackScenery): void {
  new GLTFLoader().load('/models/coast_props.glb', ({ scene }) => {
    const bound = new Set<THREE.Material>();
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.frustumCulled = false;
      const m = o.material as THREE.Material;
      if (!bound.has(m)) {
        bindTrackUniforms(m);
        bound.add(m);
      }
    });
    const place = (name: string, x: number, y: number, d: number, ry: number, s = 1) => {
      const obj = scene.getObjectByName(name)!.clone();
      obj.position.set(x, y, -d);
      obj.rotation.y = ry;
      obj.scale.setScalar(s);
      world.group.add(obj);
      world.landmarks.push({ d, obj });
      return obj;
    };
    const ferrisAt = [230, 1500, 2600];
    for (const d of ferrisAt) wheels.push(place('Ferris', 34, -0.4, d, -0.3).getObjectByName('Wheel')!);
    for (let i = 0, d = 90; d < 3850; i++, d += 130) {
      if (ferrisAt.some((f) => Math.abs(f - d) < 40)) continue;
      place('Boat', 24 + ((i * 17) % 23), -0.6, d, (i * 1.3) % 6.28, 0.9 + (i % 3) * 0.2);
    }
  });
}

export function updateCoastProps(time: number): void {
  for (const wheel of wheels) {
    wheel.rotation.z = time * 0.18;
    for (const c of wheel.children) {
      if (c.name.startsWith('Gondola')) c.rotation.z = -wheel.rotation.z;
    }
  }
}
