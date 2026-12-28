import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bindTrackUniforms } from '../shaders';
import type { CarRig } from './car';

const RAIJIN_SCALE = 1.06;
const RAIJIN_GLB_URL = '/models/kurogane_raijin_s92.glb';
const DEFAULT_PAINT_HEX = '#2f4558';

let cachedScene: THREE.Group | null = null;
let loadPromise: Promise<THREE.Group> | null = null;
let cachedShadowTex: THREE.CanvasTexture | null = null;

function getShadowTex(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 128, 18, 64, 128, 118);
  grad.addColorStop(0, 'rgba(0,0,0,0.8)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.44)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

export function loadRaijinPrototype(): Promise<THREE.Group> {
  if (cachedScene) return Promise.resolve(cachedScene);
  if (!loadPromise) {
    loadPromise = new Promise<THREE.Group>((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load(
        RAIJIN_GLB_URL,
        (gltf) => {
          cachedScene = gltf.scene;
          resolve(cachedScene);
        },
        undefined,
        (err) => {
          loadPromise = null;
          reject(err);
        }
      );
    });
  }
  return loadPromise;
}

/**
 * Instantiates a playable CarRig from the loaded Kurogane Raijin S92 GLB.
 * - Rotates +Z forward GLB by PI to match Ocean Drive's -Z forward convention
 * - Binds dynamic road curvature/elevation/banking uniforms to every material
 * - Preserves factory Midnight Titanium clearcoat paint and supports Garage swatches
 * - Hooks up steerable/spinning Wheel_FL/FR/RL/RR and dual left titanium exhaust tips
 */
export function buildRaijinCarRig(proto: THREE.Group, paintHex = DEFAULT_PAINT_HEX): CarRig {
  const root = new THREE.Group();
  root.name = 'RaijinS92_Root';

  // Grounded radial contact shadow matching Ocean Drive footprint
  const shadowGeo = new THREE.PlaneGeometry(2.72, 5.5);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getShadowTex(),
    transparent: true,
    depthWrite: false,
    opacity: 0.82,
  });
  bindTrackUniforms(shadowMat);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.set(0, 0.032, 0.02);
  root.add(shadow);

  const car = proto.clone(true);
  car.rotation.y = Math.PI; // Nose -Z, Tail +Z
  car.scale.setScalar(RAIJIN_SCALE);
  root.add(car);

  const paintMaterials: THREE.MeshStandardMaterial[] = [];
  const origPaintState = new Map<
    THREE.MeshStandardMaterial,
    { color: THREE.Color; map: THREE.Texture | null }
  >();
  const tailMaterials: THREE.MeshStandardMaterial[] = [];
  const headMaterials: THREE.MeshStandardMaterial[] = [];
  const clonedMats = new Map<THREE.Material, THREE.Material>();

  car.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = srcMats.map((m) => {
      if (clonedMats.has(m)) return clonedMats.get(m)!;
      const cloned = m.clone();
      bindTrackUniforms(cloned);
      clonedMats.set(m, cloned);

      if (cloned instanceof THREE.MeshStandardMaterial) {
        if (cloned.name === 'Mat_Body_Paint_MidnightTitanium') {
          // Lift deep linear GLB baseColor [0.085,0.118,0.165] & dial metalness slightly
          // so curved fenders/trunk read as rich metallic titanium even under low-light night fills
          cloned.color.setRGB(0.16, 0.24, 0.34);
          cloned.metalness = 0.68;
          cloned.roughness = 0.24;
          cloned.envMapIntensity = 1.95;
          if (cloned instanceof THREE.MeshPhysicalMaterial) {
            cloned.clearcoat = 1.0;
            cloned.clearcoatRoughness = 0.04;
          }
          origPaintState.set(cloned, {
            color: cloned.color.clone(),
            map: cloned.map,
          });
          paintMaterials.push(cloned);
        } else if (cloned.name === 'Mat_Taillight_Signature') {
          cloned.emissiveIntensity = 3.2;
          tailMaterials.unshift(cloned);
        } else if (cloned.name === 'Mat_Rear_Reflector') {
          cloned.emissiveIntensity = 1.2;
          tailMaterials.push(cloned);
        } else if (cloned.name === 'Mat_Headlight_LED') {
          cloned.emissiveIntensity = 3.5;
          headMaterials.push(cloned);
        } else if (cloned.name === 'Mat_Glass_Tinted') {
          cloned.envMapIntensity = 1.5;
        }
      }
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });

  // Wire up wheels (fixed brake calipers remain safely under Body in the GLB!)
  const wFL = car.getObjectByName('Wheel_FL');
  const wFR = car.getObjectByName('Wheel_FR');
  const wRL = car.getObjectByName('Wheel_RL');
  const wRR = car.getObjectByName('Wheel_RR');
  const wheels: THREE.Group[] = [];
  const frontPivots: THREE.Group[] = [];
  for (const w of [wFL, wFR, wRL, wRR]) {
    if (w) {
      w.rotation.order = 'YXZ';
      wheels.push(w as THREE.Group);
    }
  }
  if (wFL) frontPivots.push(wFL as THREE.Group);
  if (wFR) frontPivots.push(wFR as THREE.Group);

  const setPaint = (hex: string) => {
    const isFactory = hex.toLowerCase() === DEFAULT_PAINT_HEX;
    paintMaterials.forEach((pm) => {
      const orig = origPaintState.get(pm);
      if (isFactory && orig) {
        pm.color.copy(orig.color);
        if (pm.map !== orig.map) {
          pm.map = orig.map;
          pm.needsUpdate = true;
        }
      } else {
        pm.color.set(hex);
        if (pm.map !== null) {
          pm.map = null;
          pm.needsUpdate = true;
        }
      }
    });
  };
  setPaint(paintHex);

  // Dual burnt-blue titanium exhaust tips on the left side after 180deg Y rotation & 1.06 scale
  return {
    root,
    paintMaterials,
    wheels,
    frontPivots,
    tailMaterials,
    headMaterials,
    policeBars: [],
    exhaustZ: 2.321 * RAIJIN_SCALE,
    exhaustOffsets: [
      [-0.49, 0.25],
      [-0.38, 0.25],
    ],
    wheelRadius: 0.32 * RAIJIN_SCALE,
    wheelSpinSign: -1, // Car_Root is rotated PI around Y
    setPaint,
  };
}
