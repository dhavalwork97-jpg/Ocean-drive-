import * as THREE from 'three';
import { trackCurveUniforms } from './shaders';

const CURVE_VERTEX_SNIPPET = `
  float bd = -wp.z;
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
  wp.x += bx;
  wp.y += by + wp.x * clamp(curv * uBank * 14.0, -0.07, 0.07);
`;

export interface GpuSpraySystem {
  points: THREE.Points;
  update: (time: number, speed: number, slide: number, wet: number, night: number) => void;
}

/**
 * 100% GPU-driven tire spray & dry drift smoke particle system.
 * Zero per-frame CPU particle iteration or buffer uploads.
 */
export function createGpuSpraySystem(count = 480): GpuSpraySystem {
  const seeds = new Float32Array(count * 4);
  const pos = new Float32Array(count * 3); // dummy positions required by Three.js
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = Math.random(); // phase
    seeds[i * 4 + 1] = i % 2 === 0 ? -1 : 1; // left/right tire
    seeds[i * 4 + 2] = Math.random(); // lateral jitter
    seeds[i * 4 + 3] = Math.random(); // speed/height jitter
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uSlide: { value: 0 },
    uWet: { value: 0 },
    uNight: { value: 0 },
    ...trackCurveUniforms,
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime, uSpeed, uSlide, uWet;
      uniform float uAmpA, uFreqA, uAmpB, uFreqB, uElevA, uElevFreq, uBank;
      varying float vLife;
      varying float vSmoke;
      void main() {
        float fast = clamp(uSpeed / 54.0, 0.0, 1.0);
        float sliding = clamp(abs(uSlide) * 0.75, 0.0, 1.0);
        float rate = 1.6 + aSeed.w * 1.4 + fast * 0.8;
        float age = fract(uTime * rate + aSeed.x);
        float side = aSeed.y;
        float spread = 0.25 + age * (1.2 + sliding * 1.1);
        vec3 local = vec3(
          side * (0.98 + (aSeed.z - 0.5) * spread),
          0.08 + age * (1.0 - age * 0.55) * (0.9 + aSeed.w * 1.6) * max(fast, sliding * 0.85),
          1.45 + age * (1.4 + 5.2 * fast) * (0.65 + aSeed.w * 0.55)
        );
        vec4 wp = modelMatrix * vec4(local, 1.0);
        ${CURVE_VERTEX_SNIPPET}
        vec4 mv = viewMatrix * wp;
        gl_Position = projectionMatrix * mv;
        float baseSize = mix(22.0, 62.0, age) * (0.55 + fast * 0.45 + sliding * 0.55);
        gl_PointSize = clamp(baseSize / max(-mv.z, 1.0), 1.0, 56.0);
        vLife = age;
        vSmoke = max(uWet * fast * 0.72, sliding * 0.85);
      }
    `,
    fragmentShader: `
      uniform float uWet, uNight;
      varying float vLife;
      varying float vSmoke;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        if (r > 1.0) discard;
        float soft = pow(1.0 - r, 1.7);
        float fade = smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
        vec3 wetCol = mix(vec3(0.76, 0.84, 0.94), vec3(0.42, 0.52, 0.70), uNight);
        vec3 dryCol = mix(vec3(0.92, 0.92, 0.90), vec3(0.55, 0.58, 0.64), uNight);
        vec3 col = mix(dryCol, wetCol, uWet);
        gl_FragColor = vec4(col, soft * fade * vSmoke * 0.42);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update(time: number, speed: number, slide: number, wet: number, night: number) {
      uniforms.uTime.value = time;
      uniforms.uSpeed.value = speed;
      uniforms.uSlide.value = slide;
      uniforms.uWet.value = wet;
      uniforms.uNight.value = night;
    },
  };
}

export interface GpuSparkSystem {
  points: THREE.Points;
  spawn: (x: number, d: number, intensity?: number, now?: number) => void;
  update: (now: number) => void;
}

/**
 * 100% GPU ballistic collision sparks.
 * CPU only writes origin/velocity once at impact; gravity, motion, color cooling,
 * and fade all execute in the vertex/fragment shaders.
 */
export function createGpuSparkSystem(maxSparks = 280): GpuSparkSystem {
  const origins = new Float32Array(maxSparks * 3);
  const vels = new Float32Array(maxSparks * 3);
  const meta = new Float32Array(maxSparks * 2); // [startTime, duration]
  for (let i = 0; i < maxSparks; i++) {
    origins[i * 3 + 1] = -200;
    meta[i * 2] = -999;
    meta[i * 2 + 1] = 0.01;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(origins, 3);
  const velAttr = new THREE.BufferAttribute(vels, 3);
  const metaAttr = new THREE.BufferAttribute(meta, 2);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aVel', velAttr);
  geo.setAttribute('aMeta', metaAttr);

  const uniforms = {
    uNow: { value: 0 },
    ...trackCurveUniforms,
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aVel;
      attribute vec2 aMeta;
      uniform float uNow;
      uniform float uAmpA, uFreqA, uAmpB, uFreqB, uElevA, uElevFreq, uBank;
      varying float vAge;
      void main() {
        float age = (uNow - aMeta.x) / max(aMeta.y, 0.001);
        vAge = age;
        if (age < 0.0 || age > 1.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }
        float t = uNow - aMeta.x;
        vec3 p = position + aVel * t;
        p.y = max(0.06, p.y - 9.0 * t * t);
        vec4 wp = vec4(p, 1.0);
        ${CURVE_VERTEX_SNIPPET}
        vec4 mv = viewMatrix * wp;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((24.0 * (1.0 - age * 0.55)) / max(-mv.z, 1.0), 1.5, 28.0);
      }
    `,
    fragmentShader: `
      varying float vAge;
      void main() {
        if (vAge < 0.0 || vAge > 1.0) discard;
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        if (r > 1.0) discard;
        float glow = pow(1.0 - r, 2.1);
        // Cooling blackbody gradient: white-hot -> gold -> ember orange
        vec3 hot = vec3(4.5, 4.0, 2.6);
        vec3 mid = vec3(3.6, 1.9, 0.35);
        vec3 cool = vec3(1.8, 0.35, 0.08);
        vec3 col = vAge < 0.35 ? mix(hot, mid, vAge / 0.35) : mix(mid, cool, (vAge - 0.35) / 0.65);
        gl_FragColor = vec4(col * glow * (1.0 - vAge), 1.0);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let cursor = 0;

  return {
    points,
    spawn(x: number, d: number, intensity = 1, now = uniforms.uNow.value) {
      const burst = Math.min(34, Math.max(12, Math.round(20 * intensity)));
      for (let i = 0; i < burst; i++) {
        const idx = cursor;
        cursor = (cursor + 1) % maxSparks;
        const o = idx * 3;
        origins[o] = x + (Math.random() - 0.5) * 0.45;
        origins[o + 1] = 0.52 + Math.random() * 0.32;
        origins[o + 2] = -d + (Math.random() - 0.5) * 0.45;
        vels[o] = (Math.random() - 0.5) * 14 * intensity;
        vels[o + 1] = (3.2 + Math.random() * 6.5) * intensity;
        vels[o + 2] = (5 + Math.random() * 14) * intensity;
        meta[idx * 2] = now;
        meta[idx * 2 + 1] = 0.34 + Math.random() * 0.34;
      }
      posAttr.needsUpdate = true;
      velAttr.needsUpdate = true;
      metaAttr.needsUpdate = true;
    },
    update(now: number) {
      uniforms.uNow.value = now;
    },
  };
}

export interface GpuRainSystem {
  points: THREE.Points;
  update: (time: number, camPos: THREE.Vector3, rain: number, speed: number) => void;
}

/**
 * 100% GPU 3D world-space rain volume wrapped seamlessly around the camera
 * for true parallax depth when speeding through Rain & Night modes.
 */
export function createGpuRainSystem(count = 1100): GpuRainSystem {
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 44;
    pos[i * 3 + 1] = Math.random() * 24;
    pos[i * 3 + 2] = -Math.random() * 68;
    seeds[i * 2] = Math.random();
    seeds[i * 2 + 1] = 0.7 + Math.random() * 0.7;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));

  const uniforms = {
    uTime: { value: 0 },
    uRain: { value: 0 },
    uSpeed: { value: 0 },
    uCam: { value: new THREE.Vector3() },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec2 aSeed;
      uniform float uTime, uRain, uSpeed;
      uniform vec3 uCam;
      varying float vAlpha;
      void main() {
        vec3 box = vec3(44.0, 24.0, 68.0);
        vec3 p = position;
        p.y = mod(p.y - uTime * (16.0 * aSeed.y), box.y);
        p.z = -mod(-p.z - uCam.z, box.z) + uCam.z - 4.0;
        p.x = mod(p.x - uCam.x + box.x * 0.5, box.x) + uCam.x - box.x * 0.5;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((10.0 + uSpeed * 0.12) / max(-mv.z, 1.5), 1.0, 12.0);
        vAlpha = uRain * (1.0 - smoothstep(10.0, 66.0, -mv.z)) * (0.28 + 0.35 * aSeed.x);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        vec2 c = gl_PointCoord - 0.5;
        // Elongated vertical raindrop streak
        float d = length(vec2(c.x * 3.8, c.y));
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.05, d) * vAlpha;
        gl_FragColor = vec4(vec3(0.65, 0.78, 0.96), a);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update(time: number, camPos: THREE.Vector3, rain: number, speed: number) {
      points.visible = rain > 0.01;
      uniforms.uTime.value = time;
      uniforms.uRain.value = rain;
      uniforms.uSpeed.value = speed;
      uniforms.uCam.value.copy(camPos);
    },
  };
}

export interface GpuAmbientSystem {
  points: THREE.Points;
  update: (time: number, camPos: THREE.Vector3, theme: 'coast' | 'canyon' | 'alpine', night: number) => void;
}

/**
 * 100% GPU ambient environmental particles (zero CPU loops per frame):
 * - Ocean Coast: drifting shoreline sea-spray mist hovering above the waves
 * - Sunset Canyon: warm sunlit desert dust motes across the pass
 * - Alpine Pass: delicate drifting snow flurries
 */
export function createGpuAmbientSystem(count = 260): GpuAmbientSystem {
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = Math.random(); // lateral normalized
    pos[i * 3 + 1] = Math.random(); // height normalized
    pos[i * 3 + 2] = -Math.random() * 140; // z offset ahead
    seeds[i * 3] = Math.random(); // phase
    seeds[i * 3 + 1] = 0.65 + Math.random() * 0.7; // speed factor
    seeds[i * 3 + 2] = 0.6 + Math.random() * 0.8; // size factor
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const uniforms = {
    uTime: { value: 0 },
    uCamZ: { value: 0 },
    uTheme: { value: 0 }, // 0 = coast spray, 1 = canyon dust, 2 = alpine snow
    uNight: { value: 0 },
    ...trackCurveUniforms,
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime, uCamZ, uTheme, uNight;
      uniform float uAmpA, uFreqA, uAmpB, uFreqB, uElevA, uElevFreq, uBank;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float zSpan = 140.0;
        float wz = -mod(-position.z - uCamZ, zSpan) + uCamZ - 6.0;
        float ph = aSeed.x * 6.2831;
        float wx = 0.0;
        float wy = 0.0;
        float size = 12.0;

        if (uTheme < 0.5) {
          // Coastal shoreline sea-spray mist drifting gently off the surf
          float age = fract(uTime * 0.22 * aSeed.y + aSeed.x);
          wx = 16.5 + position.x * 11.0 - age * 4.2 + sin(uTime * 0.8 + ph) * 1.2;
          wy = -0.1 + age * 4.8 * (0.6 + position.y * 0.6);
          size = mix(42.0, 96.0, age) * aSeed.z;
          vAlpha = smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.45, 1.0, age)) * mix(0.26, 0.14, uNight);
          vColor = mix(vec3(0.84, 0.94, 0.99), vec3(0.32, 0.44, 0.66), uNight);
        } else if (uTheme < 1.5) {
          // Warm sunlit desert dust motes across Sunset Canyon
          wx = (position.x - 0.5) * 44.0 + sin(uTime * 0.45 * aSeed.y + ph) * 3.0;
          wy = 0.6 + mod(position.y * 16.0 + uTime * 0.35 * aSeed.y, 16.0);
          size = 16.0 * aSeed.z;
          vAlpha = mix(0.38, 0.18, uNight) * (0.45 + 0.55 * sin(uTime * 1.6 + ph));
          vColor = mix(vec3(0.98, 0.82, 0.58), vec3(0.82, 0.46, 0.32), uNight);
        } else {
          // Drifting snow flurries in Alpine Pass
          wx = (position.x - 0.5) * 48.0 + sin(uTime * 0.9 * aSeed.y + ph) * 2.4;
          wy = mod(position.y * 22.0 - uTime * (2.6 * aSeed.y), 22.0);
          size = 15.0 * aSeed.z;
          vAlpha = mix(0.68, 0.44, uNight) * (0.5 + 0.5 * aSeed.x);
          vColor = mix(vec3(0.95, 0.98, 1.0), vec3(0.68, 0.78, 0.95), uNight);
        }

        vec4 wp = vec4(wx, wy, wz, 1.0);
        ${CURVE_VERTEX_SNIPPET}
        vec4 mv = viewMatrix * wp;
        gl_Position = projectionMatrix * mv;
        float fade = smoothstep(2.0, 12.0, -mv.z) * (1.0 - smoothstep(90.0, 138.0, -mv.z));
        vAlpha *= fade;
        gl_PointSize = clamp(size / max(-mv.z, 2.0), 1.5, 48.0);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha < 0.01) discard;
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        if (r > 1.0) discard;
        float soft = pow(1.0 - r, 1.8);
        gl_FragColor = vec4(vColor, soft * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update(time: number, camPos: THREE.Vector3, theme: 'coast' | 'canyon' | 'alpine', night: number) {
      uniforms.uTime.value = time;
      uniforms.uCamZ.value = camPos.z;
      uniforms.uTheme.value = theme === 'coast' ? 0 : theme === 'canyon' ? 1 : 2;
      uniforms.uNight.value = night;
    },
  };
}

