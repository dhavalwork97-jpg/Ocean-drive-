import * as THREE from 'three';

export interface OceanSystem {
  mesh: THREE.Mesh;
  foam: THREE.Mesh;
  update: (time: number, shallowHex: string, deepHex: string, night: number) => void;
}

/**
 * Animated low-poly stylized coastal ocean water with wave displacement,
 * Fresnel sky tint, and shimmering shoreline foam.
 */
export function createCoastalOcean(length = 3600): OceanSystem {
  const geo = new THREE.PlaneGeometry(360, length, 24, 180);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color('#17b5c4') },
    uDeep: { value: new THREE.Color('#0a5e85') },
    uNight: { value: 0 },
  };

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#17b5c4'),
    roughness: 0.14,
    metalness: 0.65,
    flatShading: true,
  });

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'uniform float uTime;\nvarying float vWave;\nvarying float vShore;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
#include <begin_vertex>
float w1 = sin(position.z * 0.09 + uTime * 2.1 + position.x * 0.15) * 0.38;
float w2 = cos(position.z * 0.17 - uTime * 1.5 + position.x * 0.28) * 0.20;
transformed.y += w1 + w2;
vWave = (w1 + w2) * 0.8 + 0.5;
vShore = clamp((position.x + 180.0) / 140.0, 0.0, 1.0);
`
      );
    shader.fragmentShader =
      'uniform vec3 uShallow, uDeep;\nuniform float uNight;\nvarying float vWave;\nvarying float vShore;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
#include <color_fragment>
vec3 waterCol = mix(uShallow, uDeep, vShore);
float crest = smoothstep(0.66, 0.96, vWave);
waterCol = mix(waterCol, mix(vec3(0.88, 0.97, 1.0), vec3(0.25, 0.55, 0.78), uNight), crest * 0.45);
diffuseColor.rgb = waterCol;
`
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(194, -0.78, -length * 0.5 + 180);
  mesh.frustumCulled = false;

  // Animated shoreline foam ribbon
  const foamGeo = new THREE.PlaneGeometry(3.2, length, 2, 180);
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#e6f8ff'),
    transparent: true,
    opacity: 0.58,
  });
  const foam = new THREE.Mesh(foamGeo, foamMat);
  foam.position.set(15.2, -0.62, -length * 0.5 + 180);
  foam.frustumCulled = false;

  return {
    mesh,
    foam,
    update(time: number, shallowHex: string, deepHex: string, night: number) {
      uniforms.uTime.value = time;
      uniforms.uShallow.value.set(shallowHex);
      uniforms.uDeep.value.set(deepHex);
      uniforms.uNight.value = night;
      foam.position.x = 15.0 + Math.sin(time * 1.4) * 0.55;
      foamMat.opacity = night > 0.5 ? 0.24 : 0.58;
    },
  };
}
