import type {
  BoostPadDef,
  CarId,
  CarSpec,
  GhostSample,
  LeaderboardEntry,
  OncomingDef,
  QualityLevel,
  RaceMode,
  RaceModeDef,
  RivalDef,
  TrackId,
  TrackParams,
  TrafficKind,
  WeatherLook,
  WeatherMode,
} from './types';

export const DT = 1 / 120;
export const MAX_TIME = 180;
export const GO_TIME = 3;
export const TRACK_LEN = 4600;

export const RACE_MODES: Record<RaceMode, RaceModeDef> = {
  sprint: {
    id: 'sprint',
    label: 'Sprint (100%)',
    lapLength: 2000,
    totalLaps: 1,
    totalDistance: 2000,
  },
  laps: {
    id: 'laps',
    label: '2 Laps',
    lapLength: 1800,
    totalLaps: 2,
    totalDistance: 3600,
  },
};

export const TRACKS: Record<TrackId, TrackParams> = {
  sweeper: {
    id: 'sweeper',
    ampA: 60,
    freqA: 0.007,
    ampB: 8,
    freqB: 0.019,
    elevA: 1.8,
    elevFreq: 0.006,
    bank: 0.025,
    pace: 1.0,
    roadWidth: 14.0,
    label: 'Ocean Coast',
    subtitle: 'Wide high-speed sweepers, turquoise ocean & neon Miami skyline.',
    difficulty: 'Easy',
    theme: 'coast',
    recommendedWx: 'clear',
    curveRating: 2,
    elevRating: 1,
    accentColor: '#19f0ff',
  },
  twisty: {
    id: 'twisty',
    ampA: 24,
    freqA: 0.0175,
    ampB: 5,
    freqB: 0.036,
    elevA: 3.4,
    elevFreq: 0.011,
    bank: 0.045,
    pace: 0.78,
    roadWidth: 12.4,
    label: 'Sunset Canyon',
    subtitle: 'Rhythmic S-curves, warm coastal hills & technical drift hairpins.',
    difficulty: 'Medium',
    theme: 'canyon',
    recommendedWx: 'sunset',
    curveRating: 4,
    elevRating: 3,
    accentColor: '#ff7a1f',
  },
  mountain: {
    id: 'mountain',
    ampA: 36,
    freqA: 0.012,
    ampB: 10,
    freqB: 0.027,
    elevA: 6.2,
    elevFreq: 0.009,
    bank: 0.055,
    pace: 0.84,
    roadWidth: 11.2,
    label: 'Alpine Pass',
    subtitle: 'Snow-capped peaks, dense pine forest, steep crests & banked bends.',
    difficulty: 'Hard',
    theme: 'alpine',
    recommendedWx: 'rain',
    curveRating: 5,
    elevRating: 5,
    accentColor: '#b44dff',
  },
};

export const CAR_SPECS: Record<CarId, CarSpec> = {
  wedge: {
    id: 'wedge',
    name: 'Wedge GT',
    tagline: 'Iconic Miami supercar with razor-sharp balance.',
    accelMult: 1.0,
    topDragMult: 1.0,
    gripMult: 1.0,
    nitroChargeMult: 1.0,
    speedStat: 8,
    gripStat: 8,
    nitroStat: 7,
    defaultPaint: '#f7f8f5',
    accentHex: '#e02f43',
  },
  muscle: {
    id: 'muscle',
    name: 'Coastal Muscle',
    tagline: 'Wide-body V8 beast built for pure straight-line speed & Nitro.',
    accelMult: 1.08,
    topDragMult: 0.88,
    gripMult: 0.88,
    nitroChargeMult: 1.25,
    speedStat: 10,
    gripStat: 6,
    nitroStat: 9,
    defaultPaint: '#ffd23f',
    accentHex: '#15181e',
  },
  rally: {
    id: 'rally',
    name: 'Alpine Rally',
    tagline: 'AWD turbo hatch with unmatched corner grip & drift control.',
    accelMult: 1.05,
    topDragMult: 1.04,
    gripMult: 1.22,
    nitroChargeMult: 1.12,
    speedStat: 7,
    gripStat: 10,
    nitroStat: 8,
    defaultPaint: '#2a9d8f',
    accentHex: '#ff4f87',
  },
  raijin: {
    id: 'raijin',
    name: 'Raijin S92',
    tagline: '1992 JDM twin-turbo coupe (Kurogane Motors GLB).',
    accelMult: 1.07,
    topDragMult: 0.92,
    gripMult: 1.12,
    nitroChargeMult: 1.16,
    speedStat: 9,
    gripStat: 9,
    nitroStat: 8,
    defaultPaint: '#2f4558',
    accentHex: '#e63946',
  },
};

export const PAINT_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Pearl White', hex: '#f7f8f5' },
  { name: 'Midnight Titanium', hex: '#2f4558' },
  { name: 'Miami Pink', hex: '#ff4f87' },
  { name: 'Sunset Gold', hex: '#ffd23f' },
  { name: 'Lagoon Teal', hex: '#19d4c4' },
  { name: 'Midnight Blue', hex: '#3a66ff' },
  { name: 'Crimson Red', hex: '#e63946' },
];

export const QUALITY_CONFIGS: Record<
  QualityLevel,
  { label: string; pixelRatio: number; reflections: boolean; bloom: boolean }
> = {
  low: { label: 'Low', pixelRatio: 0.85, reflections: false, bloom: false },
  balanced: { label: 'Balanced', pixelRatio: 1.25, reflections: true, bloom: true },
  ultra: { label: 'Ultra', pixelRatio: 1.75, reflections: true, bloom: true },
};

export const WX_ORDER: WeatherMode[] = ['clear', 'rain', 'night', 'sunset'];

export const WEATHER_LOOK: Record<WeatherMode, WeatherLook> = {
  clear: {
    sky: '#4aa3e8',
    haze: '#a9d4ee',
    density: 0.0014,
    hemiIntensity: 0.56,
    sunIntensity: 1.4,
    wetness: 0.0,
    rain: 0.0,
    night: 0.0,
    oceanColor: '#17b5c4',
    oceanDeep: '#0a5e85',
  },
  rain: {
    sky: '#7c8892',
    haze: '#76838d',
    density: 0.0045,
    hemiIntensity: 1.15,
    sunIntensity: 0.55,
    wetness: 0.7,
    rain: 0.7,
    night: 0.0,
    oceanColor: '#2d6878',
    oceanDeep: '#183642',
  },
  sunset: {
    sky: '#f0906a',
    haze: '#e59a7c',
    density: 0.0022,
    hemiIntensity: 0.72,
    sunIntensity: 1.35,
    wetness: 0.0,
    rain: 0.0,
    night: 0.0,
    oceanColor: '#2b8c9c',
    oceanDeep: '#233b68',
  },
  night: {
    sky: '#05070f',
    haze: '#090e1c',
    density: 0.0055,
    hemiIntensity: 0.6,
    sunIntensity: 0.5,
    wetness: 0.55,
    rain: 0.2,
    night: 1.0,
    oceanColor: '#092d4a',
    oceanDeep: '#030d1a',
  },
};

export const RIVAL_DEFS: RivalDef[] = [
  { x: 1.2, d0: 40, v: 43.0, tau: 3.0, c: '#e63946', name: 'Bruno', style: 'rammer', f: 0.35, carId: 'muscle' },
  { x: 0.4, d0: 32, v: 45.0, tau: 3.2, c: '#f4d35e', name: 'Sunny', style: 'daredevil', f: 0.42, carId: 'wedge' },
  { x: 3.3, d0: 24, v: 46.5, tau: 3.4, c: '#2a9d8f', name: 'Mako', style: 'drafter', f: 0.49, carId: 'rally' },
  { x: 0.4, d0: 16, v: 47.5, tau: 3.6, c: '#b44dff', name: 'Vex', style: 'blocker', f: 0.56, carId: 'wedge' },
  { x: 1.2, d0: 8, v: 48.5, tau: 3.8, c: '#457b9d', name: 'Ace', style: 'pro', f: 0.63, carId: 'muscle' },
];

export function makeCurvature(track: TrackParams): (d: number) => number {
  const { ampA, freqA, ampB, freqB } = track;
  return (d: number) => ampA * freqA * freqA * Math.cos(freqA * d) + ampB * freqB * freqB * Math.cos(freqB * d);
}

export function createSeededRandom(initialSeed: number): (min?: number, max?: number) => number {
  let s = initialSeed;
  return (min = 0, max = 1) => {
    s = (s * 16807) % 2147483647;
    return min + (s / 2147483647) * (max - min);
  };
}

export function buildOncomingDefs(): OncomingDef[] {
  const rand = createSeededRandom(31);
  const colors = ['#e8ecf2', '#7e8fa6', '#e76f51', '#3d5a80', '#f4a261', '#5a8f7b'];
  const kinds: TrafficKind[] = ['coupe', 'suv', 'truck'];
  const list: OncomingDef[] = [];
  const lanes: Array<[number, number, number, number, number]> = [
    [-2.4, -14, 320, 220, 360],
    [2.4, 18, 240, 210, 340],
  ];
  for (const [x, v, from, a, b] of lanes) {
    for (let d = from; d < 4600; d += rand(a, b)) {
      // Guarantee no side-by-side traffic wall with the opposite lane
      let spawnD = d;
      while (list.some((other) => other.x !== x && Math.abs(other.d - spawnD) < 58)) {
        spawnD += 72;
      }
      if (spawnD >= 4600) break;
      list.push({
        x,
        v,
        d: spawnD,
        c: colors[Math.floor(rand(0, colors.length))],
        kind: kinds[Math.floor(rand(0, kinds.length))],
      });
    }
  }
  return list;
}

export interface RoadBounds {
  wallX: number;
  shoulderX: number;
  rivalClamp: number;
  trafficLaneX: number;
}

export function getRoadBounds(roadWidth: number): RoadBounds {
  const wallX = Math.max(4.25, roadWidth * 0.5 - 1.2);
  return {
    wallX,
    shoulderX: wallX - 0.7,
    rivalClamp: wallX - 0.45,
    trafficLaneX: Number(Math.max(2.35, wallX * 0.52).toFixed(2)),
  };
}

export function oncomingX(c: OncomingDef, roadWidth: number): number {
  return (c.x < 0 ? -1 : 1) * getRoadBounds(roadWidth).trafficLaneX;
}

export function buildBoostPads(): BoostPadDef[] {
  const rand = createSeededRandom(777);
  const pads: BoostPadDef[] = [];
  const lanes = [-2.8, 0, 2.8];
  for (let d = 160; d < 3500; d += rand(200, 300)) {
    pads.push({
      x: lanes[Math.floor(rand(0, lanes.length))],
      d,
      width: 2.4,
      length: 9.5,
    });
  }
  return pads;
}

export function rivalDistance(r: RivalDef, t: number, pace: number): number {
  const u = Math.max(0, t - GO_TIME);
  return r.d0 + r.v * pace * (u - r.tau * (1 - Math.exp(-u / r.tau)));
}

export function oncomingDistance(c: OncomingDef, t: number): number {
  return c.d + c.v * Math.max(0, t - GO_TIME);
}

/**
 * Computes rival lateral position with smooth dodge avoidance around both
 * same-direction and oncoming traffic using the active track pace.
 */
export function rivalLateral(
  r: RivalDef,
  t: number,
  oncoming: OncomingDef[],
  pace = 1
): number {
  const d = rivalDistance(r, t, pace);
  let x = r.x + 0.55 * Math.sin(Math.max(0, t - GO_TIME) * r.f);

  for (const c of oncoming) {
    const cd = oncomingDistance(c, t);
    const gap = cd - d;
    // Larger lookahead window for head-on oncoming cars
    const ahead = c.v < 0 ? 58 : 34;
    const behind = 12;
    if (gap > -behind && gap < ahead && Math.abs(c.x - x) < 2.55) {
      const lookRatio = gap >= 0 ? 1 - gap / ahead : 1 + gap / behind;
      const strength = Math.max(0, Math.min(1, lookRatio * 1.45));
      // Smoothly steer into the open lane away from the traffic car
      const dodgeTarget = c.x > 0 ? -2.2 : 2.2;
      x += (dodgeTarget - x) * strength;
    }
  }
  return Math.max(-3.6, Math.min(3.6, x));
}

// Local Leaderboard storage helpers
const lbKey = (trk: TrackId, mode: RaceMode) => `od-lb-${trk}-${mode}`;

export function loadLeaderboard(trk: TrackId, mode: RaceMode): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(lbKey(trk, mode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function saveLeaderboardEntry(
  trk: TrackId,
  mode: RaceMode,
  entry: LeaderboardEntry
): { entries: LeaderboardEntry[]; isNewRecord: boolean } {
  const existing = loadLeaderboard(trk, mode);
  const prevBest = existing[0]?.time ?? Infinity;
  const isNewRecord = entry.time < prevBest;
  const merged = [...existing, entry].sort((a, b) => a.time - b.time).slice(0, 5);
  try {
    localStorage.setItem(lbKey(trk, mode), JSON.stringify(merged));
    if (isNewRecord) {
      localStorage.setItem(`od-best-${trk}-${mode}`, String(entry.time));
    }
  } catch {
    // ignore quota errors
  }
  return { entries: merged, isNewRecord };
}

// Ghost Car recording storage helpers (sampled every 0.1s)
const ghostKey = (trk: TrackId, mode: RaceMode) => `od-ghost-${trk}-${mode}`;

export function loadGhost(trk: TrackId, mode: RaceMode): GhostSample[] {
  try {
    const raw = localStorage.getItem(ghostKey(trk, mode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGhost(trk: TrackId, mode: RaceMode, samples: GhostSample[]): void {
  try {
    localStorage.setItem(ghostKey(trk, mode), JSON.stringify(samples));
  } catch {
    // ignore quota errors
  }
}
