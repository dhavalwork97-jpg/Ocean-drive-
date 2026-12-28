import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { ExportTarget } from './types';
import { createDetailedCar } from './procedural/car';
import { createPalmTree, createPineTree } from './procedural/trees';
import { createCoastalHillSample } from './procedural/terrain';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildExportObject(target: ExportTarget): { object: THREE.Object3D; filename: string } {
  if (target === 'car') {
    const car = createDetailedCar({ livery: true, paintHex: '#f7f8f5', isPolice: false });
    car.root.name = 'OceanDrive_Car';
    return { object: car.root, filename: 'ocean-drive-car.glb' };
  }
  if (target === 'palm') {
    const palm = createPalmTree({ seed: 101, height: 7.2 });
    palm.name = 'OceanDrive_PalmTree';
    return { object: palm, filename: 'ocean-drive-palm-tree.glb' };
  }
  if (target === 'pine') {
    const pine = createPineTree({ seed: 202, height: 9.5 });
    pine.name = 'OceanDrive_PineTree';
    return { object: pine, filename: 'ocean-drive-pine-tree.glb' };
  }
  if (target === 'hill') {
    const hill = createCoastalHillSample();
    hill.name = 'OceanDrive_CoastalHill';
    return { object: hill, filename: 'ocean-drive-coastal-hill.glb' };
  }

  // Export all procedural assets arranged neatly in one pack
  const pack = new THREE.Group();
  pack.name = 'OceanDrive_ProceduralPack';

  const car = createDetailedCar({ livery: true, paintHex: '#f7f8f5' }).root;
  car.position.set(0, 0, 0);
  pack.add(car);

  const palm = createPalmTree({ seed: 101, height: 7.2 });
  palm.position.set(5.5, 0, 0);
  pack.add(palm);

  const pine = createPineTree({ seed: 202, height: 9.5 });
  pine.position.set(-5.5, 0, 0);
  pack.add(pine);

  const hill = createCoastalHillSample();
  hill.position.set(0, 0, -24);
  pack.add(hill);

  return { object: pack, filename: 'ocean-drive-procedural-pack.glb' };
}

export async function exportProceduralGLB(target: ExportTarget): Promise<string> {
  const exporter = new GLTFExporter();
  const { object, filename } = buildExportObject(target);

  return new Promise((resolve, reject) => {
    exporter.parse(
      object,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          downloadBlob(blob, filename);
          resolve(filename);
        } else {
          const blob = new Blob([JSON.stringify(result)], { type: 'application/json' });
          downloadBlob(blob, filename.replace(/\.glb$/, '.gltf'));
          resolve(filename);
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}
