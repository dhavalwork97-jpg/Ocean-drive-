import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bindTrackUniforms } from '../shaders';
import type { CarRig } from './car';

const kit = new GLTFLoader().loadAsync('/models/cars.glb');
// Small tiling normal maps: carbon weave and metallic paint flake
function normalMap(size: number, tilt: (x: number, y: number) => [number, number]): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [nx, ny] = tilt(x, y);
      data.set([128 + nx * 127, 128 + ny * 127, 255, 255], (y * size + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
const weave = normalMap(32, (x, y) =>
  ((x >> 3) + (y >> 3)) % 2 ? [Math.sin((x * Math.PI) / 4) * 0.5, 0] : [0, Math.sin((y * Math.PI) / 4) * 0.5]
);
const flake = normalMap(64, () => [(Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3]);

const std = (p: THREE.MeshStandardMaterialParameters) => {
  const m = new THREE.MeshStandardMaterial(p);
  bindTrackUniforms(m);
  return m;
};
const shared = {
  Glass: std({ color: '#0b1520', metalness: 0.6, roughness: 0.05, transparent: true, opacity: 0.62, envMapIntensity: 1.8 }),
  Trim: std({ color: '#2a2d33', metalness: 0.35, roughness: 0.55, normalMap: weave }),
  Rubber: std({ color: '#111214', metalness: 0, roughness: 0.85 }),
  Alloy: std({ color: '#c3c9d1', metalness: 1, roughness: 0.28, envMapIntensity: 1.4 }),
  Chrome: std({ color: '#f2f4f7', metalness: 1, roughness: 0.07, envMapIntensity: 1.6 }),
};

/** Swaps a rival or traffic car's body for a Blender model, keeping its wheels, paint and lights. */
export function dressCar(rig: CarRig, name: string): void {
  kit.then(({ scene }) => {
    const hasWheel = (o: THREE.Object3D): boolean =>
      rig.wheels.includes(o as THREE.Group) || o.children.some(hasWheel);
    for (const child of rig.root.children) {
      const shadow =
        child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial && child.material.transparent;
      if (!shadow && !hasWheel(child)) child.visible = false;
    }
    const paint = rig.paintMaterials[0] as THREE.MeshPhysicalMaterial;
    paint.normalMap = flake;
    paint.normalScale.set(0.35, 0.35);
    paint.metalness = 0.65;
    paint.roughness = 0.32;
    paint.needsUpdate = true;
    const mats: Record<string, THREE.Material> = {
      ...shared,
      Paint: paint,
      Head: rig.headMaterials[0],
      Tail: rig.tailMaterials[0],
    };
    const dress = (obj: THREE.Object3D) => {
      obj.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = mats[o.name.split('_')[1]];
        o.frustumCulled = false;
      });
      return obj;
    };
    for (const wheel of rig.wheels) {
      wheel.children.forEach((c) => (c.visible = false));
      const model = dress(scene.getObjectByName('wheel')!.clone());
      model.scale.setScalar((rig.wheelRadius ?? 0.45) / 0.45);
      wheel.add(model);
    }
    const body = scene.getObjectByName(name)!.clone();
    dress(body);
    // Match the body's wheel arches to this rig's wheelbase
    rig.root.updateMatrixWorld(true);
    const zs = rig.wheels.map((w) => rig.root.worldToLocal(w.getWorldPosition(new THREE.Vector3())).z);
    body.scale.z = (Math.max(...zs) - Math.min(...zs)) / 3.04;
    rig.root.add(body);
  });
}
