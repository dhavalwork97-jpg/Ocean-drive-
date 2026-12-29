import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bindTrackUniforms } from '../shaders';
import { createEnvContactShadowMaterial } from './environment';
import type { TrackScenery } from './world';

const spin: THREE.Object3D[] = [];
const cabins: THREE.Object3D[] = [];
const balloons: THREE.Object3D[] = [];

/** Swaps in and places the Blender-made models from tools/make_world.py. */
export function addWorldKit(
  coast: TrackScenery,
  canyon: TrackScenery,
  alpine: TrackScenery
): void {
  new GLTFLoader().load('/models/world_kit.glb', ({ scene }) => {
    const get = (n: string) => scene.getObjectByName(n) as THREE.Mesh;
    const mat = get('Gantry').material as THREE.MeshStandardMaterial;
    bindTrackUniforms(mat);
    scene.traverse((o) => (o.frustumCulled = false));

    for (const world of [coast, alpine]) {
      world.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const m = /^(hotel|snowrock)(\d)$/.exec(o.name);
        if (m) o.geometry = get((m[1] === 'hotel' ? 'Hotel' : 'Rock') + m[2]).geometry;
      });
    }

    const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const shadowMat = createEnvContactShadowMaterial(0.5);
    const shade = (obj: THREE.Object3D, w: number, l: number) => {
      const s = new THREE.Mesh(shadowGeo, shadowMat);
      s.scale.set(w, 1, l);
      s.position.y = 0.14;
      s.frustumCulled = false;
      obj.add(s);
    };

    const place = (w: TrackScenery, name: string, x: number, y: number, d: number, ry = 0) => {
      const obj = get(name).clone();
      obj.position.set(x, y, -d);
      obj.rotation.y = ry;
      w.group.add(obj);
      w.landmarks.push({ d, obj });
      return obj;
    };
    for (let i = 0, d = 130; d < 3800; i++, d += 290) {
      const s = i % 2 ? 1 : -1;
      const mill = place(canyon, 'Windmill', s * 15, -0.2, d, -s * 0.3);
      shade(mill, 8, 8);
      spin.push(mill.getObjectByName('Blades')!);
      balloons.push(place(canyon, 'Balloon', -s * (18 + (i % 3) * 9), 16 + (i % 4) * 3, d + 130));
      for (let k = 0; k < 3; k++) shade(place(alpine, 'House', s * (15 + (k % 2) * 5), -0.2, d + 60 + k * 9, s > 0 ? Math.PI : 0), 9, 10);
    }
    for (const d of [300, 1180, 2250]) cabins.push(place(alpine, 'Cable', 0, 0, d).getObjectByName('Cabin')!);
    for (const d of [1080, 2200]) place(canyon, 'Bridge', 0, 0, d);

    for (const world of [coast, canyon, alpine]) {
      const decorate = () => {
        for (const arch of world.gateGroup.children) {
          const [left, right] = arch.children;
          if (!left.visible) continue;
          const gantry = get('Gantry').clone();
          gantry.position.set(0, 0, left.position.z - 0.3);
          gantry.scale.x = Math.abs(left.position.x) / 7;
          left.visible = right.visible = false;
          arch.add(gantry);
        }
      };
      const rebuild = world.rebuildGates;
      world.rebuildGates = (mode) => {
        rebuild(mode);
        decorate();
      };
      decorate();
    }

  });
}

export function updateWorldKit(time: number): void {
  for (const b of spin) b.rotation.z = time * 1.2;
  cabins.forEach((c, i) => (c.position.x = 18 * Math.sin(time * 0.2 + i * 2)));
  balloons.forEach((b, i) => (b.position.y = 18 + (i % 4) * 3 + Math.sin(time * 0.5 + i)));
}
