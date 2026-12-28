import * as THREE from 'three';

export type SurfaceKind = 'stucco' | 'asphalt' | 'paint' | 'grain' | 'glass' | 'metal' | 'bark' | 'rock' | 'tread' | 'carbon';

interface SurfaceMaps {
  tile: number;
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

const TEX_SIZE = 256;
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function valueNoise(freq: number): (x: number, y: number) => number {
  const grid = Array.from({ length: freq * freq }, rand);
  const at = (x: number, y: number) => grid[(y % freq) * freq + (x % freq)];
  return (x: number, y: number) => {
    const fx = (x * freq) / TEX_SIZE;
    const fy = (y * freq) / TEX_SIZE;
    const i = fx | 0;
    const j = fy | 0;
    const u = fx - i;
    const v = fy - j;
    const a = at(i, j);
    const b = at(i + 1, j);
    const c = at(i, j + 1);
    const d = at(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function makeCanvasTex(data: Uint8ClampedArray, srgb: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function buildSurface(
  tile: number,
  rough: number,
  fill: (H: Float32Array, C: Float32Array, R: Float32Array) => void,
  strength: number
): SurfaceMaps {
  const total = TEX_SIZE * TEX_SIZE;
  const H = new Float32Array(total);
  const C = new Float32Array(total).fill(0.95);
  const R = new Float32Array(total).fill(rough);
  fill(H, C, R);

  const col = new Uint8ClampedArray(total * 4);
  const ro = new Uint8ClampedArray(total * 4);
  const no = new Uint8ClampedArray(total * 4);
  const h = (x: number, y: number) => H[((y + TEX_SIZE) % TEX_SIZE) * TEX_SIZE + ((x + TEX_SIZE) % TEX_SIZE)];

  for (let y = 0, i = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++, i++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * strength;
      const ny = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      const c = Math.max(0, Math.min(255, C[i] * 255));
      const r = Math.max(0, Math.min(255, R[i] * 255));
      const o = i * 4;
      col[o] = col[o + 1] = col[o + 2] = c;
      col[o + 3] = 255;
      ro[o] = ro[o + 1] = ro[o + 2] = r;
      ro[o + 3] = 255;
      no[o] = 128 + (127 * nx) / len;
      no[o + 1] = 128 + (127 * ny) / len;
      no[o + 2] = 128 + 127 / len;
      no[o + 3] = 255;
    }
  }
  return {
    tile,
    map: makeCanvasTex(col, true),
    roughnessMap: makeCanvasTex(ro, false),
    normalMap: makeCanvasTex(no, false),
  };
}

const grainy = (freq: number, amp: number, shade: number) => (H: Float32Array, C: Float32Array) => {
  const a = valueNoise(freq);
  const b = valueNoise(freq * 2);
  for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
    const x = i % TEX_SIZE;
    const y = (i / TEX_SIZE) | 0;
    const v = a(x, y) * 0.6 + b(x, y) * 0.4;
    H[i] = v * amp;
    C[i] -= (1 - v) * shade;
  }
};

function randomWalk(
  len: number,
  wobble: number,
  width: number,
  mark: (idx: number) => void,
  angle?: number
): void {
  let x = rand() * TEX_SIZE;
  let y = rand() * TEX_SIZE;
  let a = angle === undefined ? rand() * Math.PI * 2 : angle;
  for (let s = 0; s < len; s++) {
    a += (rand() - 0.5) * wobble;
    x += Math.cos(a);
    y += Math.sin(a);
    for (let w = 0; w < width; w++) {
      const yy = (((y | 0) + w) % TEX_SIZE + TEX_SIZE) % TEX_SIZE;
      const xx = (((x | 0) % TEX_SIZE) + TEX_SIZE) % TEX_SIZE;
      mark(yy * TEX_SIZE + xx);
    }
  }
}

export const SURFACES: Record<Exclude<SurfaceKind, 'metal'>, SurfaceMaps> = {
  stucco: buildSurface(1.6, 0.92, grainy(40, 1, 0.22), 2.2),
  asphalt: buildSurface(
    4.0,
    0.9,
    (H, C, R) => {
      grainy(64, 0.7, 0.55)(H, C);
      for (let k = 0; k < 14; k++) {
        randomWalk(60 + rand() * 240, 0.7, k < 5 ? 3 : 1, (i) => {
          H[i] = -1.2;
          C[i] = 0.3;
          R[i] = 1.0;
        });
      }
    },
    1.8
  ),
  paint: buildSurface(
    1.2,
    0.22,
    (H, C, R) => {
      for (let k = 0; k < 140; k++) {
        randomWalk(
          8 + rand() * 36,
          0.05,
          1,
          (i) => {
            H[i] = -0.22;
            C[i] = 0.82;
            R[i] = 0.62;
          },
          k < 100 ? 0.15 + rand() * 0.2 : undefined
        );
      }
    },
    1.3
  ),
  grain: buildSurface(1.5, 0.85, grainy(32, 0.6, 0.2), 1.2),
  glass: buildSurface(3.0, 0.08, grainy(4, 0.4, 0.04), 0.5),
  bark: buildSurface(
    1.8,
    0.94,
    (H, C, R) => {
      const f1 = valueNoise(16);
      const f2 = valueNoise(48);
      for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
        const x = i % TEX_SIZE;
        const y = (i / TEX_SIZE) | 0;
        const furrow = Math.sin((x / TEX_SIZE) * Math.PI * 22 + f1(x, y) * 3.5) * 0.5 + 0.5;
        const ring = Math.sin((y / TEX_SIZE) * Math.PI * 12) * 0.18;
        const v = furrow * 0.62 + f2(x, y) * 0.38 + ring;
        H[i] = v * 1.15;
        C[i] = 0.68 + v * 0.28;
        R[i] = 0.86 + (1 - furrow) * 0.14;
      }
    },
    2.8
  ),
  rock: buildSurface(
    3.5,
    0.92,
    (H, C, R) => {
      const coarse = valueNoise(10);
      const mid = valueNoise(28);
      const fine = valueNoise(64);
      for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
        const x = i % TEX_SIZE;
        const y = (i / TEX_SIZE) | 0;
        const strata = Math.sin((y / TEX_SIZE) * Math.PI * 10 + coarse(x, y) * 4.2) * 0.22;
        const v = coarse(x, y) * 0.48 + mid(x, y) * 0.32 + fine(x, y) * 0.2 + strata;
        H[i] = v * 1.4;
        C[i] = 0.72 + v * 0.24;
        R[i] = 0.82 + (1 - fine(x, y)) * 0.18;
      }
    },
    2.6
  ),
  tread: buildSurface(
    0.85,
    0.86,
    (H, C, R) => {
      for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
        const x = i % TEX_SIZE;
        const y = (i / TEX_SIZE) | 0;
        const u = x / TEX_SIZE;
        const v = y / TEX_SIZE;
        const centerDist = Math.abs(u - 0.5);
        const mainGroove = Math.abs(centerDist - 0.16) < 0.03 || centerDist < 0.025;
        const chevron = ((v * 14 + centerDist * 6.5) % 1) < 0.22;
        const groove = mainGroove || chevron;
        H[i] = groove ? -0.95 : 0.45;
        C[i] = groove ? 0.38 : 0.82;
        R[i] = groove ? 0.98 : 0.78;
      }
    },
    3.0
  ),
  carbon: buildSurface(
    0.34,
    0.36,
    (H, C, R) => {
      for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
        const x = i % TEX_SIZE;
        const y = (i / TEX_SIZE) | 0;
        // Authentic 2x2 diagonal twill weave
        const cellX = (x >> 4) & 3;
        const cellY = (y >> 4) & 3;
        const diag = (cellX + cellY) & 3;
        const over = diag < 2;
        const lx = (x & 15) / 15;
        const ly = (y & 15) / 15;
        const crown = over ? Math.sin(lx * Math.PI) : Math.sin(ly * Math.PI);
        const strand = over ? 0.5 + 0.5 * Math.sin(ly * Math.PI * 6) : 0.5 + 0.5 * Math.sin(lx * Math.PI * 6);
        H[i] = crown * 0.75 + strand * 0.14;
        C[i] = over ? 0.22 + crown * 0.16 : 0.12 + crown * 0.11;
        R[i] = over ? 0.24 + (1 - crown) * 0.18 : 0.34 + (1 - crown) * 0.2;
      }
    },
    2.4
  ),
};

const METALNESS: Partial<Record<SurfaceKind, number>> = {
  paint: 0.32,
  glass: 0.88,
  metal: 0.82,
  carbon: 0.28,
};

const materialCache = new Map<string, THREE.MeshStandardMaterial>();

export function getMaterial(hex: string, kind: SurfaceKind = 'grain'): THREE.MeshStandardMaterial {
  const key = `${hex}|${kind}`;
  const cached = materialCache.get(key);
  if (cached) return cached;
  const s = SURFACES[kind === 'metal' ? 'paint' : kind];
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    map: s.map,
    roughnessMap: s.roughnessMap,
    normalMap: s.normalMap,
    roughness: kind === 'paint' ? 0.92 : 1.0,
    metalness: METALNESS[kind] ?? 0,
  });
  materialCache.set(key, m);
  return m;
}

export function meterUV<T extends THREE.BufferGeometry>(geo: T, tile: number): T {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  let uv = geo.attributes.uv;
  if (!uv) {
    uv = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ay > ax && ay > az) uv.setXY(i, x / tile, z / tile);
    else if (ax > az) uv.setXY(i, z / tile, y / tile);
    else uv.setXY(i, x / tile, y / tile);
  }
  return geo;
}

export function createSoftPuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Generates a crisp procedural highway texture spanning full road width (U: 0..1)
 * and repeating lengthwise (V). Guaranteed crisp on every GPU & WebGL backend.
 */
export function createHighwayTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const W = 512;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const rc = document.createElement('canvas');
  rc.width = W;
  rc.height = H;
  const rctx = rc.getContext('2d')!;

  // Base dark gritty asphalt
  ctx.fillStyle = '#383c44';
  ctx.fillRect(0, 0, W, H);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, W, H);

  // Subtle asphalt aggregate noise
  let s = 2026;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16000; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const v = 42 + Math.floor(rnd() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Darkened polished tire-wear tracks (slightly glossier in roughnessMap)
  const tracks = [0.22, 0.34, 0.66, 0.78];
  for (const tx of tracks) {
    const gx = ctx.createLinearGradient((tx - 0.05) * W, 0, (tx + 0.05) * W, 0);
    gx.addColorStop(0, 'rgba(18,20,24,0)');
    gx.addColorStop(0.5, 'rgba(18,20,24,0.42)');
    gx.addColorStop(1, 'rgba(18,20,24,0)');
    ctx.fillStyle = gx;
    ctx.fillRect((tx - 0.05) * W, 0, 0.1 * W, H);

    const rgx = rctx.createLinearGradient((tx - 0.05) * W, 0, (tx + 0.05) * W, 0);
    rgx.addColorStop(0, 'rgba(110,110,110,0)');
    rgx.addColorStop(0.5, 'rgba(110,110,110,0.55)');
    rgx.addColorStop(1, 'rgba(110,110,110,0)');
    rctx.fillStyle = rgx;
    rctx.fillRect((tx - 0.05) * W, 0, 0.1 * W, H);
  }

  // Transverse tar expansion seam
  ctx.fillStyle = 'rgba(14,16,20,0.72)';
  ctx.fillRect(0, 504, W, 10);
  ctx.fillStyle = 'rgba(24,26,30,0.35)';
  ctx.fillRect(0, 514, W, 4);

  // Alternating red & white racing curbs / rumble strips on both edges
  const curbW = 28;
  const segH = 128;
  for (let y = 0; y < H; y += segH) {
    const isRed = (y / segH) % 2 === 0;
    ctx.fillStyle = isRed ? '#e02836' : '#f2f4f8';
    ctx.fillRect(0, y, curbW, segH);
    ctx.fillRect(W - curbW, y, curbW, segH);
  }

  // Crisp white solid shoulder edge lines
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(curbW + 10, 0, 12, H);
  ctx.fillRect(W - curbW - 22, 0, 12, H);

  // Double solid amber/yellow center line
  ctx.fillStyle = '#f5bf2b';
  ctx.fillRect(W * 0.5 - 11, 0, 8, H);
  ctx.fillRect(W * 0.5 + 3, 0, 8, H);

  // Dashed white lane dividers (left & right lanes)
  ctx.fillStyle = '#e8edf2';
  for (let y = 40; y < H; y += 256) {
    ctx.fillRect(W * 0.28 - 4, y, 8, 128);
    ctx.fillRect(W * 0.72 - 4, y, 8, 128);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  return { map, roughnessMap };
}

/**
 * Generates a custom race-livery texture atlas for the player's wedge sports car.
 */
export function createCarLiveryMaterial(): THREE.MeshStandardMaterial {
  let cs = 911;
  const cr = (a = 0, b = 1) => a + ((cs = (cs * 16807) % 2147483647) / 2147483647) * (b - a);
  const makeSheet = (fill: string): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d')!;
    g.fillStyle = fill;
    g.fillRect(0, 0, 1024, 1024);
    return [c, g];
  };

  const [cc, C] = makeSheet('#f7f8f5');
  const [, H] = makeSheet('#808080');
  const [rc, R] = makeSheet('#444444');

  const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, f: string) => {
    g.fillStyle = f;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const chips = (x1: number, y1: number, x2: number, y2: number, n: number, spread: number) => {
    for (let i = 0; i < n; i++) {
      const t = cr();
      const x = x1 + (x2 - x1) * t + cr(-spread, spread);
      const y = y1 + (y2 - y1) * t + cr(-spread, spread);
      const r = cr() ** 3 * 4 + 0.6;
      dot(C, x, y, r, cr() < 0.6 ? '#8e9297' : '#4a3b32');
      dot(H, x, y, r, '#5a5a5a');
      dot(R, x, y, r, '#c8c8c8');
    }
  };
  const shade = (x: number, y: number, r: number, rgb: string, a: number) => {
    const g = C.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    C.fillStyle = g;
    C.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const seam = (pts: Array<[number, number]>) => {
    for (const [g, w, f] of [
      [C, 8, 'rgba(20,24,30,0.14)'],
      [C, 2, '#4a4d54'],
      [H, 3, '#303030'],
    ] as Array<[CanvasRenderingContext2D, number, string]>) {
      g.lineWidth = w;
      g.strokeStyle = f;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
    }
  };
  const decal = (text: string, x: number, y: number, size: number, fg: string, bg?: string) => {
    C.font = `bold italic ${size}px system-ui, sans-serif`;
    C.textAlign = 'center';
    C.textBaseline = 'middle';
    if (bg) dot(C, x, y, size * 0.76, bg);
    C.fillStyle = fg;
    C.fillText(text, x, y);
  };

  // Left and right sides
  for (const [top, dir] of [
    [0, 1],
    [200, -1],
  ]) {
    const X = (z: number) => (dir * z + 2.3) * 200;
    const Y = (y: number) => top + (1.25 - y) * 200;
    const P = (z: number, y: number): [number, number] => [X(z), Y(y)];
    C.save();
    C.beginPath();
    C.rect(0, top, 1024, 200);
    C.clip();
    C.fillStyle = '#e02f43';
    C.fillRect(0, Y(0.6), 920, 9);
    C.fillStyle = '#18b7ad';
    C.fillRect(0, Y(0.555), 920, 5);
    decal('86', X(0.05), Y(0.75), 36, '#142d47', '#ffd23f');
    decal('OCEAN DRIVE', X(0.0), Y(0.49), 20, '#142d47');
    seam([P(-0.65, 0.4), P(-0.6, 0.98), P(0.72, 1.05), P(0.66, 0.4), P(-0.65, 0.4)]);
    const dust = C.createLinearGradient(0, Y(0.72), 0, Y(0.35));
    dust.addColorStop(0, 'rgba(110,92,68,0)');
    dust.addColorStop(1, 'rgba(84,68,48,0.45)');
    C.fillStyle = dust;
    C.fillRect(0, Y(0.72), 920, 100);
    for (const z of [-1.45, 1.4]) {
      shade(X(z), Y(0.42), 140, '0,0,0', 0.65);
      dot(C, X(z), Y(0.42), 88, '#17181b');
      dot(H, X(z), Y(0.42), 88, '#404040');
      dot(R, X(z), Y(0.42), 88, '#e0e0e0');
    }
    chips(0, Y(0.37), 920, Y(0.37), 160, 5);
    C.restore();
  }

  // Top surface (nose to tail)
  {
    const X = (z: number) => (z + 2.3) * 200;
    const Y = (x: number) => 400 + (x + 1.05) * 200;
    const P = (z: number, x: number): [number, number] => [X(z), Y(x)];
    seam([P(-2, -0.75), P(-0.75, -0.8), P(-0.75, 0.8), P(-2, 0.75), P(-2, -0.75)]);
    seam([P(0.55, -0.82), P(1.75, -0.82), P(1.75, 0.82), P(0.55, 0.82), P(0.55, -0.82)]);
    for (const x of [-0.16, 0.08]) {
      C.fillStyle = '#e02f43';
      C.fillRect(0, Y(x), X(-0.75), 14);
    }
    C.fillStyle = '#18b7ad';
    C.fillRect(0, Y(-0.04), X(-0.75), 6);
    chips(8, Y(-1), 8, Y(1), 90, 8);
  }

  // Front and rear fascias
  for (const [left, rear] of [
    [0, 0],
    [460, 1],
  ]) {
    const Y = (y: number) => 820 + (1.25 - y) * 200;
    const g = C.createLinearGradient(0, Y(0.75), 0, Y(0.33));
    g.addColorStop(0, 'rgba(90,70,48,0)');
    g.addColorStop(1, 'rgba(70,54,36,0.55)');
    C.fillStyle = g;
    C.fillRect(left, Y(0.75), 420, 100);
    if (rear) {
      decal('MIAMI 86', left + 210, Y(0.6), 26, '#142d47');
      seam([
        [left + 100, Y(0.7)],
        [left + 320, Y(0.7)],
      ]);
    }
    chips(left, Y(0.38), left + 420, Y(0.38), 90, 6);
  }

  // Normal map from height sheet
  const hData = H.getImageData(0, 0, 1024, 1024).data;
  const nCanvas = document.createElement('canvas');
  nCanvas.width = nCanvas.height = 1024;
  const nCtx = nCanvas.getContext('2d')!;
  const img = nCtx.createImageData(1024, 1024);
  const at = (x: number, y: number) => hData[(((y + 1024) % 1024) * 1024 + ((x + 1024) % 1024)) * 4];
  for (let y = 0, i = 0; y < 1024; y++) {
    for (let x = 0; x < 1024; x++, i += 4) {
      const a = (at(x - 1, y) - at(x + 1, y)) / 90;
      const b = (at(x, y + 1) - at(x, y - 1)) / 90;
      const l = Math.hypot(a, b, 1);
      img.data[i] = 128 + (127 * a) / l;
      img.data[i + 1] = 128 + (127 * b) / l;
      img.data[i + 2] = 128 + 127 / l;
      img.data[i + 3] = 255;
    }
  }
  nCtx.putImageData(img, 0, 0);

  const mk = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };

  return new THREE.MeshPhysicalMaterial({
    map: mk(cc, true),
    roughnessMap: mk(rc, false),
    normalMap: mk(nCanvas, false),
    roughness: 0.72,
    metalness: 0.32,
    clearcoat: 0.96,
    clearcoatRoughness: 0.07,
    reflectivity: 0.95,
  });
}

/**
 * Generates a brushed cross-drilled stainless-steel brake rotor disc texture.
 */
export function createBrakeRotorTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const cx = S / 2;
  g.fillStyle = '#9aa2ac';
  g.fillRect(0, 0, S, S);
  // Concentric brushed machining grooves
  for (let r = 18; r < 62; r += 2) {
    g.strokeStyle = r % 4 === 0 ? 'rgba(235,240,248,0.45)' : 'rgba(65,72,82,0.4)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.stroke();
  }
  // Cross-drilled ventilation holes
  g.fillStyle = '#1f2329';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const rr = 30 + k * 9.5;
      const aa = a + k * 0.14;
      g.beginPath();
      g.arc(cx + Math.cos(aa) * rr, cx + Math.sin(aa) * rr, 2.0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Dark center hat
  g.fillStyle = '#252a32';
  g.beginPath();
  g.arc(cx, cx, 22, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
