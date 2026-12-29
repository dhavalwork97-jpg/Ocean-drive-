export type TrackId = 'sweeper' | 'twisty' | 'mountain';
export type WeatherMode = 'clear' | 'rain' | 'night' | 'sunset';
export type RaceMode = 'sprint' | 'laps';
export type CarId = 'wedge' | 'muscle' | 'rally' | 'raijin';
export type QualityLevel = 'low' | 'balanced' | 'ultra';
export type ToneMapMode = 'aces' | 'agx' | 'uncharted2';
export type TrafficKind = 'coupe' | 'suv' | 'truck';

export interface TrackParams {
  id: TrackId;
  ampA: number;
  freqA: number;
  ampB: number;
  freqB: number;
  elevA: number;
  elevFreq: number;
  bank: number;
  pace: number;
  roadWidth: number;
  label: string;
  subtitle: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  theme: 'coast' | 'canyon' | 'alpine';
  recommendedWx: WeatherMode;
  curveRating: number; // 1..5
  elevRating: number; // 1..5
  accentColor: string;
}

export interface CarSpec {
  id: CarId;
  name: string;
  tagline: string;
  accelMult: number;
  topDragMult: number;
  gripMult: number;
  nitroChargeMult: number;
  speedStat: number; // 1..10
  gripStat: number; // 1..10
  nitroStat: number; // 1..10
  defaultPaint: string;
  accentHex: string;
}

export interface RaceModeDef {
  id: RaceMode;
  label: string;
  lapLength: number;
  totalLaps: number;
  totalDistance: number;
}

export interface WeatherLook {
  sky: string;
  haze: string;
  density: number;
  hemiIntensity: number;
  sunIntensity: number;
  wetness: number;
  rain: number;
  night: number;
  oceanColor: string;
  oceanDeep: string;
}

export interface RivalState {
  d: number;
  x: number;
  vx: number;
  v: number;
  targetX: number;
  heading: number;
  braking: boolean;
  hitAt: number;
  done: number;
  wreck: number;
  shovedAt: number;
  aggro: boolean;
}

export interface ImpactEvent {
  x: number;
  d: number;
  intensity: number;
}

export interface SimState {
  i: number;
  v: number;
  x: number;
  vx: number;
  d: number;
  cx: number;
  a: number;
  lag: number;
  lane: number;
  done: number;
  place: number;
  hitAt: number;
  slide: number;
  steer: number;
  heading: number; // body yaw relative to road tangent (rad)
  yawRate: number; // rad/s
  roll: number;    // chassis lateral G roll (rad)
  pitch: number;   // chassis brake dive / accel squat (rad)
  // Fun gameplay mechanics
  nitro: number; // 0..100
  boosting: boolean;
  padBoostTimer: number;
  driftTurboTimer: number;
  driftCharge: number; // 0..1
  wasDrifting: boolean;
  /** Brake-tap drift direction: -1 left, 0 none, 1 right */
  drift: number;
  driftTime: number;
  neutralTime: number;
  brakeHeld: boolean;
  drafting: number; // 0..1
  lastPadIdx: number;
  nearMisses: number;
  takedowns: number;
  combo: number;
  comboTimer: number;
  score: number;
  maxSpeed: number; // m/s
  lastNearMissAt: number;
  // Race mode progress
  lap: number;
  lapStartTime: number;
  bestLap: number;
  checkpoint: number;
  eventText: string;
  eventTimer: number;
  eventSound: 'none' | 'countdown' | 'go' | 'boost' | 'pad' | 'driftTurbo' | 'nearmiss' | 'checkpoint' | 'lap' | 'finish' | 'hit' | 'guardrail';
  // Live AI rivals & impact juice
  rivals: RivalState[];
  impacts: ImpactEvent[];
  hitStopTimer: number;
}

export interface RivalDef {
  x: number;
  d0: number;
  v: number;
  tau: number;
  c: string;
  f: number;
  carId: CarId;
  name: string;
  style: 'blocker' | 'rammer' | 'drafter' | 'daredevil' | 'pro';
}

export interface OncomingDef {
  x: number;
  v: number;
  d: number;
  c: string;
  kind: TrafficKind;
}

export interface BoostPadDef {
  x: number;
  d: number;
  width: number;
  length: number;
}

export interface LeaderboardEntry {
  time: number;
  score: number;
  maxSpeedMph: number;
  carName: string;
  place: number;
  date: string;
}

export interface GhostSample {
  d: number;
  x: number;
}

export type ExportTarget = 'car' | 'palm' | 'pine' | 'hill' | 'all';
