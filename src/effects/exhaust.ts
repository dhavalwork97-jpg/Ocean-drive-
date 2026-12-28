import * as THREE from 'three';
import { bindTrackUniforms, trackCurveUniforms } from '../shaders';

export function createExhaust(playerGroup: THREE.Group, puffTex: THREE.Texture) {
  const flameGeo = new THREE.ConeGeometry(0.088, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const flameUniforms = {
    uTime: { value: 0 },
    uBurn: { value: 0 },
    uBoost: { value: 0 },
    ...trackCurveUniforms,
  };
  const flamePlasmaMat = new THREE.ShaderMaterial({
    uniforms: flameUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNorm;
      uniform float uTime, uBoost;
      uniform float uAmpA, uFreqA, uAmpB, uFreqB, uElevA, uElevFreq, uBank;
      void main() {
        vUv = uv;
        vNorm = normal;
        vec3 t = position;
        float tip = clamp(t.z, 0.0, 1.0);
        float wobble = sin(uTime * 68.0 - tip * 12.0) * 0.014 * tip * (1.0 + uBoost * 0.8);
        t.x += wobble;
        vec4 mvPosition = modelMatrix * vec4(t, 1.0);
        float bd = -mvPosition.z;
        float bp = 8.0 + (transpose(mat3(viewMatrix)) * viewMatrix[3].xyz).z;
        float cBd = uAmpA * (1.0 - cos(uFreqA * bd)) + uAmpB * (1.0 - cos(uFreqB * bd));
        float cBp = uAmpA * (1.0 - cos(uFreqA * bp)) + uAmpB * (1.0 - cos(uFreqB * bp));
        float dC = uAmpA * uFreqA * sin(uFreqA * bp) + uAmpB * uFreqB * sin(uFreqB * bp);
        float bx = cBd - cBp - dC * (bd - bp);
        float eBd = uElevA * sin(uElevFreq * bd);
        float eBp = uElevA * sin(uElevFreq * bp);
        float dE = uElevA * uElevFreq * cos(uElevFreq * bp);
        float by = (eBd - eBp - dE * (bd - bp)) * smoothstep(0.0, 26.0, abs(bd - bp));
        float curv = uAmpA * uFreqA * uFreqA * cos(uFreqA * bd) + uAmpB * uFreqB * uFreqB * cos(uFreqB * bd);
        mvPosition.x += bx;
        mvPosition.y += by + mvPosition.x * clamp(curv * uBank * 14.0, -0.07, 0.07);
        gl_Position = projectionMatrix * viewMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime, uBurn, uBoost;
      void main() {
        float z = clamp(1.0 - vUv.y, 0.0, 1.0); // 0 at tailpipe tip -> 1 at flame tail
        float coreFade = pow(1.0 - z, 1.45);
        float baseSmooth = smoothstep(0.0, 0.08, z);
        float turb = 0.72 + 0.28 * sin(z * 22.0 - uTime * 54.0 + vUv.x * 12.56);
        float diamonds = 0.55 + 0.45 * pow(max(0.0, sin(z * 24.0 - uTime * 42.0)), 4.0) * uBoost;
        vec3 tipCol = mix(vec3(2.8, 3.6, 5.2), vec3(2.2, 4.8, 6.2), uBoost);
        vec3 midCol = mix(vec3(4.5, 2.0, 0.35), vec3(1.4, 2.6, 5.5), uBoost * 0.72);
        vec3 endCol = mix(vec3(3.2, 0.65, 0.08), vec3(4.8, 0.55, 2.6), uBoost);
        vec3 col = z < 0.28 ? mix(tipCol, midCol, z / 0.28) : mix(midCol, endCol, (z - 0.28) / 0.72);
        float alpha = coreFade * baseSmooth * turb * clamp(uBurn, 0.0, 1.6);
        gl_FragColor = vec4(col * diamonds * (0.9 + uBoost * 0.45), alpha);
      }
    `,
  });

  // Subtle exhaust heat-haze shimmer planes (zero extra post-processing pass!)
  const heatGeo = new THREE.PlaneGeometry(0.42, 0.26);
  const heatMat = new THREE.MeshBasicMaterial({
    map: puffTex,
    color: new THREE.Color('#ffdfb0'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  bindTrackUniforms(heatMat);
  const heatPuffs: THREE.Mesh[] = [];
  for (const hx of [-0.48, 0.48]) {
    const hp = new THREE.Mesh(heatGeo, heatMat);
    hp.position.set(hx, 0.44, 2.62);
    playerGroup.add(hp);
    heatPuffs.push(hp);
  }

  const flames: THREE.Mesh[] = [];
  for (const x of [-0.56, -0.40, 0.40, 0.56]) {
    for (let j = 0; j < 2; j++) {
      const f = new THREE.Mesh(flameGeo, flamePlasmaMat);
      f.position.set(x, 0.425, 2.46);
      f.userData = { len: j ? 0.58 : 1.08, w: j ? 0.64 : 1.08 };
      f.visible = false;
      playerGroup.add(f);
      flames.push(f);
    }
  }

  return { flameUniforms, heatMat, heatPuffs, flames };
}
