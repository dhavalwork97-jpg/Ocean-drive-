import type { CarId, SimState } from './types';

export interface AudioFrameInput {
  speed: number;
  accel: number;
  slide: number;
  boosting: boolean;
  drafting: number;
  rain: number;
  wetness: number;
  playing: boolean;
  carId: CarId;
}

interface EngineProfile {
  baseFreq: number;
  maxFreq: number;
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  osc2Ratio: number;
  subGain: number;
  lopeRate: number;
  lopeDepth: number;
  filterBase: number;
  filterPeak: number;
  filterQ: number;
  turboGain: number;
  drive: number;
  bovStrength: number;
}

const ENGINE_PROFILES: Record<CarId, EngineProfile> = {
  // High-revving exotic flat-plane / V10 GT
  wedge: {
    baseFreq: 68,
    maxFreq: 215,
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.498, // muscular fifth harmonic
    subGain: 0.28,
    lopeRate: 0,
    lopeDepth: 0,
    filterBase: 320,
    filterPeak: 1850,
    filterQ: 2.2,
    turboGain: 0.022,
    drive: 18,
    bovStrength: 0.6,
  },
  // Deep big-block V8 muscle rumble with idle cam lope
  muscle: {
    baseFreq: 42,
    maxFreq: 138,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Ratio: 1.99, // deep octave growl
    subGain: 0.56,
    lopeRate: 4.6,
    lopeDepth: 0.24,
    filterBase: 210,
    filterPeak: 1120,
    filterQ: 1.4,
    turboGain: 0.0,
    drive: 26,
    bovStrength: 0.25,
  },
  // Gritty turbo flat-4 boxer + prominent spooling turbo whine
  rally: {
    baseFreq: 56,
    maxFreq: 174,
    osc1Type: 'square',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.016, // uneven boxer header detune
    subGain: 0.36,
    lopeRate: 6.5,
    lopeDepth: 0.14,
    filterBase: 280,
    filterPeak: 1520,
    filterQ: 2.8,
    turboGain: 0.068,
    drive: 22,
    bovStrength: 1.0,
  },
  // Smooth 1990s JDM inline-6 twin-turbo screamer
  raijin: {
    baseFreq: 62,
    maxFreq: 205,
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.5, // silky I6 fifth harmonic
    subGain: 0.32,
    lopeRate: 0,
    lopeDepth: 0,
    filterBase: 300,
    filterPeak: 1920,
    filterQ: 2.5,
    turboGain: 0.056,
    drive: 20,
    bovStrength: 0.95,
  },
};

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

const GEAR_THRESHOLDS = [12, 22, 32, 43, 55, 76]; // m/s upshift speeds (6-speed box)

// Classic OutRun / Miami synthwave progression: Am - F - C - G (MIDI notes)
const RADIO_CHORDS: number[][] = [
  [57, 60, 64, 69], // Am
  [53, 57, 60, 65], // F
  [48, 55, 60, 64], // C
  [55, 59, 62, 67], // G
];
const RADIO_BASS: number[] = [33, 29, 36, 31]; // A1, F1, C2, G1
const RADIO_ARP_PATTERNS: number[][] = [
  [0, 1, 2, 3, 2, 1, 2, 0],
  [0, 2, 1, 3, 2, 1, 0, 2],
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Procedural Web Audio sound engine for Ocean Drive:
 * - Soft master dynamics compressor & separate SFX / Synthwave Radio buses
 * - Per-car engine harmonics (Wedge GT / V8 Muscle / Turbo Rally) with 6-speed gearbox & saturation
 * - Turbocharger spool & blow-off valve flutter / exhaust backfire pop
 * - Dynamic drift tire screech (shifts between dry rubber squeal & wet asphalt hiss)
 * - 100+ mph aerodynamic wind rush & slipstream draft whoosh
 * - Layered foley SFX (boost pad sub-drop, nitro jet, Doppler near-miss, metallic crash, guardrail scrape)
 * - Optional lookahead-scheduled 116 BPM synthwave radio loop
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Rain & wind continuous layers
  private rainGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Tire screech continuous layer
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechToneOsc: OscillatorNode | null = null;
  private screechToneGain: GainNode | null = null;

  // Engine continuous layers
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engSubOsc: OscillatorNode | null = null;
  private engSubGain: GainNode | null = null;
  private engLfo: OscillatorNode | null = null;
  private engLfoGain: GainNode | null = null;
  private engShaper: WaveShaperNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // State tracking
  private muted = false;
  private radioEnabled = false;
  private activeCarId: CarId | null = null;
  private prevGear = 0;
  private prevBoosting = false;
  private prevThrottleHigh = false;
  private lastBovAt = 0;
  private lastGuardrailAt = 0;
  private lastShiftAt = 0;
  private boostLevel = 0;
  private isPlayingAudio = false;

  // Synthwave lookahead scheduler
  private radioTimer: number | null = null;
  private radioStep = 0;
  private radioNextTime = 0;
  private readonly bpm = 116;

  constructor(initialRadio = false) {
    this.radioEnabled = initialRadio;
  }

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.radioEnabled && this.radioTimer === null) {
        this.startRadioScheduler();
      }
      return;
    }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;

      // Master bus with gentle limiter compressor so layered SFX never clip
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 14;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.52;
      comp.connect(master).connect(ctx.destination);
      this.masterGain = master;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 1.0;
      sfxBus.connect(comp);
      this.sfxBus = sfxBus;

      const musicBus = ctx.createGain();
      musicBus.gain.value = this.radioEnabled ? 0.34 : 0;
      musicBus.connect(comp);
      this.musicBus = musicBus;

      // Shared 2.5s white-noise buffer for rain, wind, tires, BOV, drums & crashes
      const bufLen = Math.floor(ctx.sampleRate * 2.5);
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      // 1) Rain ambiance
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 1150;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(rainGain).connect(sfxBus);
      rainSrc.start();
      this.rainGain = rainGain;

      // 2) 100+ mph wind rush
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 500;
      windFilter.Q.value = 0.9;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter).connect(windGain).connect(sfxBus);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // 3) Drift tire screech (filtered noise + subtle rubber squeal harmonic)
      const scSrc = ctx.createBufferSource();
      scSrc.buffer = buf;
      scSrc.loop = true;
      const scFilter = ctx.createBiquadFilter();
      scFilter.type = 'bandpass';
      scFilter.frequency.value = 1650;
      scFilter.Q.value = 4.5;
      const scGain = ctx.createGain();
      scGain.gain.value = 0;
      scSrc.connect(scFilter).connect(scGain).connect(sfxBus);
      scSrc.start();
      this.screechFilter = scFilter;
      this.screechGain = scGain;

      const scTone = ctx.createOscillator();
      scTone.type = 'sine';
      scTone.frequency.value = 1780;
      const scToneGain = ctx.createGain();
      scToneGain.gain.value = 0;
      scTone.connect(scToneGain).connect(sfxBus);
      scTone.start();
      this.screechToneOsc = scTone;
      this.screechToneGain = scToneGain;

      // 4) Per-car engine synth (osc1 + harmonic osc2 + sub + cam lope LFO -> shaper -> lowpass -> gain)
      const engOsc1 = ctx.createOscillator();
      const engOsc2 = ctx.createOscillator();
      const engSubOsc = ctx.createOscillator();
      const engOsc2Gain = ctx.createGain();
      engOsc2Gain.gain.value = 0.48;
      const engSubGain = ctx.createGain();
      engSubGain.gain.value = 0.35;

      const engShaper = ctx.createWaveShaper();
      engShaper.oversample = '2x';
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;
      engFilter.Q.value = 2.0;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      const engLfo = ctx.createOscillator();
      engLfo.type = 'sine';
      engLfo.frequency.value = 4.6;
      const engLfoGain = ctx.createGain();
      engLfoGain.gain.value = 0;
      engLfo.connect(engLfoGain).connect(engFilter.frequency);

      engOsc1.connect(engShaper);
      engOsc2.connect(engOsc2Gain).connect(engShaper);
      engSubOsc.connect(engSubGain).connect(engShaper);
      engShaper.connect(engFilter).connect(engGain).connect(sfxBus);

      engOsc1.start();
      engOsc2.start();
      engSubOsc.start();
      engLfo.start();

      this.engOsc1 = engOsc1;
      this.engOsc2 = engOsc2;
      this.engSubOsc = engSubOsc;
      this.engSubGain = engSubGain;
      this.engLfo = engLfo;
      this.engLfoGain = engLfoGain;
      this.engShaper = engShaper;
      this.engFilter = engFilter;
      this.engGain = engGain;

      // 5) Turbocharger spool whine
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 950;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain).connect(sfxBus);
      turboOsc.start();
      this.turboOsc = turboOsc;
      this.turboGain = turboGain;

      this.applyCarProfile('wedge');
      if (this.radioEnabled) {
        this.startRadioScheduler();
      }
    } catch {
      // Audio unavailable
    }
  }

  private applyCarProfile(carId: CarId): void {
    if (
      !this.engOsc1 ||
      !this.engOsc2 ||
      !this.engSubOsc ||
      !this.engSubGain ||
      !this.engLfo ||
      !this.engLfoGain ||
      !this.engShaper ||
      !this.engFilter
    ) {
      return;
    }
    this.activeCarId = carId;
    const p = ENGINE_PROFILES[carId];
    this.engOsc1.type = p.osc1Type;
    this.engOsc2.type = p.osc2Type;
    this.engSubOsc.type = 'triangle';
    this.engSubGain.gain.value = p.subGain;
    this.engShaper.curve = makeDistortionCurve(p.drive);
    this.engFilter.Q.value = p.filterQ;
    if (p.lopeRate > 0) {
      this.engLfo.frequency.value = p.lopeRate;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isRadioEnabled(): boolean {
    return this.radioEnabled;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.52, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  public toggleRadio(): boolean {
    this.radioEnabled = !this.radioEnabled;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.radioEnabled ? 0.34 : 0, this.ctx.currentTime, 0.08);
    }
    if (this.radioEnabled && this.ctx) {
      this.startRadioScheduler();
    } else {
      this.stopRadioScheduler();
    }
    return this.radioEnabled;
  }

  private computeGear(speed: number): { gear: number; rpmNorm: number } {
    for (let g = 0; g < GEAR_THRESHOLDS.length; g++) {
      if (speed < GEAR_THRESHOLDS[g]) {
        const lo = g === 0 ? 0 : GEAR_THRESHOLDS[g - 1] * 0.52;
        const hi = GEAR_THRESHOLDS[g];
        const norm = Math.max(0.08, Math.min(1.0, (speed - lo) / Math.max(4, hi - lo)));
        return { gear: g + 1, rpmNorm: norm };
      }
    }
    return { gear: 6, rpmNorm: Math.min(1.12, 0.72 + (speed - 55) / 48) };
  }

  public updateContinuous(input: AudioFrameInput): void {
    this.isPlayingAudio = input.playing;
    if (
      !this.ctx ||
      !this.rainGain ||
      !this.windFilter ||
      !this.windGain ||
      !this.screechFilter ||
      !this.screechGain ||
      !this.screechToneOsc ||
      !this.screechToneGain ||
      !this.engOsc1 ||
      !this.engOsc2 ||
      !this.engSubOsc ||
      !this.engLfoGain ||
      !this.engFilter ||
      !this.engGain ||
      !this.turboOsc ||
      !this.turboGain
    ) {
      return;
    }

    if (this.activeCarId !== input.carId) {
      this.applyCarProfile(input.carId);
    }

    const now = this.ctx.currentTime;
    const p = ENGINE_PROFILES[input.carId];

    // Rain ambiance
    this.rainGain.gain.setTargetAtTime(input.playing ? input.rain * 0.12 : 0, now, 0.12);

    // 6-speed gearbox RPM & upshift flutter
    const { gear, rpmNorm } = this.computeGear(input.speed);
    const load = Math.max(0, Math.min(1, (input.accel + 2) / 14 + (input.boosting ? 0.55 : 0)));

    if (input.playing && input.speed > 10 && gear > this.prevGear && now - this.lastShiftAt > 0.25) {
      this.lastShiftAt = now;
      if (load > 0.55 && input.carId !== 'muscle') {
        this.playBlowOff(p.bovStrength * 0.48);
      } else {
        this.playExhaustPop(input.carId === 'muscle' ? 0.85 : 0.45);
      }
    }
    this.prevGear = gear;

    // Turbo spool level
    const targetBoost = input.playing ? Math.min(1, Math.max(0, (load * rpmNorm - 0.18) * 1.4 + (input.boosting ? 0.65 : 0))) : 0;
    this.boostLevel += (targetBoost - this.boostLevel) * 0.12;

    // Turbo blow-off valve when releasing Nitro/boost or lifting off heavy throttle
    const throttleHigh = input.playing && input.speed > 16 && (input.boosting || input.accel > 3.5);
    if (
      ((this.prevBoosting && !input.boosting) || (this.prevThrottleHigh && !throttleHigh && this.boostLevel > 0.55)) &&
      now - this.lastBovAt > 0.45
    ) {
      this.lastBovAt = now;
      if (p.bovStrength > 0.35) {
        this.playBlowOff(p.bovStrength);
      } else {
        this.playExhaustPop(0.9);
      }
    }
    this.prevBoosting = input.boosting;
    this.prevThrottleHigh = throttleHigh;

    // Engine fundamental & harmonics
    const basePitch = p.baseFreq + (p.maxFreq - p.baseFreq) * rpmNorm + (input.boosting ? 24 : 0);
    const shiftDip = now - this.lastShiftAt < 0.09 ? 0.91 : 1.0;
    const f = basePitch * shiftDip;
    this.engOsc1.frequency.setTargetAtTime(f, now, 0.045);
    this.engOsc2.frequency.setTargetAtTime(f * p.osc2Ratio, now, 0.045);
    this.engSubOsc.frequency.setTargetAtTime(f * 0.5, now, 0.05);

    const cutoff = p.filterBase + (p.filterPeak - p.filterBase) * (0.28 * rpmNorm + 0.72 * load);
    this.engFilter.frequency.setTargetAtTime(cutoff, now, 0.06);

    // Muscle car idle cam lope fades out smoothly at high RPM
    const lopeAmt = input.playing ? p.lopeDepth * cutoff * Math.max(0, 1 - rpmNorm * 1.15) : 0;
    this.engLfoGain.gain.setTargetAtTime(lopeAmt, now, 0.08);

    const engVol = input.playing
      ? input.speed < 0.6
        ? 0.032 // quiet idle purr on grid
        : (0.062 + 0.042 * load + (input.boosting ? 0.03 : 0))
      : 0;
    this.engGain.gain.setTargetAtTime(engVol, now, 0.07);

    // Turbo spool whine
    const turboVol = input.playing ? p.turboGain * this.boostLevel : 0;
    this.turboOsc.frequency.setTargetAtTime(920 + 2750 * this.boostLevel + (input.boosting ? 450 : 0), now, 0.06);
    this.turboGain.gain.setTargetAtTime(turboVol, now, 0.07);

    // Dynamic drift tire screech (dry squeal vs wet asphalt hiss)
    const slip = Math.max(0, Math.min(1, (Math.abs(input.slide) - 0.24) / 0.85));
    const speedGate = Math.min(1, Math.max(0, (input.speed - 12) / 14));
    const wet = Math.max(input.wetness, input.rain);
    const screechAmt = input.playing ? slip * speedGate : 0;

    // Wet roads soften the pitch downward into water spray hiss
    this.screechFilter.frequency.setTargetAtTime(1950 - wet * 920 + slip * 360, now, 0.05);
    this.screechFilter.Q.setTargetAtTime(5.2 - wet * 3.8, now, 0.08);
    this.screechGain.gain.setTargetAtTime(screechAmt * (0.14 - wet * 0.03), now, 0.04);

    // Harmonic rubber squeal only strong on dry roads
    this.screechToneOsc.frequency.setTargetAtTime(1680 + slip * 480 + Math.sin(now * 27) * 32, now, 0.04);
    this.screechToneGain.gain.setTargetAtTime(screechAmt * (1 - wet * 0.85) * 0.024, now, 0.04);

    // 100+ mph wind rush & slipstream draft air roar
    const windRatio = Math.max(0, Math.min(1.2, (input.speed - 22) / 40)); // swells past ~50mph, roars at 100+mph
    const windEnergy = windRatio * windRatio * (1 + input.drafting * 0.45 + (input.boosting ? 0.3 : 0));
    this.windFilter.frequency.setTargetAtTime(380 + windRatio * 1280 + (input.boosting ? 350 : 0), now, 0.09);
    this.windGain.gain.setTargetAtTime(input.playing ? Math.min(0.22, windEnergy * 0.14) : 0, now, 0.1);
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainLevel = 0.2,
    delay = 0
  ): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainLevel, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g).connect(this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private playNoiseSweep(
    fStart: number,
    fEnd: number,
    duration: number,
    q: number,
    gainLevel: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(Math.max(60, fStart), t0);
    bp.frequency.exponentialRampToValueAtTime(Math.max(60, fEnd), t0 + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainLevel, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(bp).connect(g).connect(this.sfxBus);
    src.start(t0, Math.random() * 1.2, duration + 0.02);
  }

  private playBlowOff(strength = 1): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    // Crisp turbo flutter ("pssh-tu-tu")
    const s = Math.min(1, Math.max(0.2, strength));
    this.playNoiseSweep(3400, 1450, 0.12, 2.6, 0.11 * s, 0);
    this.playNoiseSweep(2700, 1150, 0.08, 3.2, 0.075 * s, 0.085);
    this.playNoiseSweep(2150, 920, 0.07, 3.8, 0.045 * s, 0.16);
  }

  private playExhaustPop(strength = 0.7): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const s = Math.min(1, Math.max(0.2, strength));
    this.playTone(130, 52, 0.07, 'sawtooth', 0.11 * s, 0);
    this.playNoiseSweep(950, 260, 0.06, 1.4, 0.08 * s, 0.005);
  }

  private duckMusic(amount = 0.35, recoverSec = 0.45): void {
    if (!this.ctx || !this.musicBus || !this.radioEnabled) return;
    const now = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(0.34 * amount, now);
    this.musicBus.gain.setTargetAtTime(0.34, now + 0.08, recoverSec * 0.4);
  }

  public playEvent(kind: SimState['eventSound']): void {
    if (kind === 'none' || !this.ctx || this.muted) return;
    switch (kind) {
      case 'countdown':
        this.playTone(440, 440, 0.13, 'square', 0.11);
        this.playTone(880, 880, 0.08, 'triangle', 0.06);
        break;

      case 'go':
        this.playTone(523.25, 1046.5, 0.28, 'sawtooth', 0.12);
        this.playTone(880, 1174.66, 0.32, 'triangle', 0.18);
        this.playNoiseSweep(800, 3200, 0.26, 1.2, 0.09);
        break;

      case 'boost':
        // Nitro ignition punch + jet whoosh
        this.playTone(140, 54, 0.22, 'sine', 0.24);
        this.playTone(220, 760, 0.36, 'sawtooth', 0.11);
        this.playNoiseSweep(650, 3600, 0.42, 1.8, 0.16);
        break;

      case 'pad':
        // Boost Pad signature sub-drop + electric synthwave fifth chime!
        this.playTone(165, 36, 0.44, 'sine', 0.36);
        this.playTone(110, 48, 0.32, 'triangle', 0.18);
        this.playNoiseSweep(900, 4200, 0.38, 2.2, 0.18);
        this.playTone(523.25, 523.25, 0.14, 'triangle', 0.12, 0.02);
        this.playTone(783.99, 1046.5, 0.24, 'sine', 0.13, 0.07);
        break;

      case 'driftTurbo':
        // Snap turbo spool release + bright pop
        this.playBlowOff(0.75);
        this.playTone(260, 680, 0.22, 'triangle', 0.15);
        this.playTone(784, 1174, 0.18, 'sine', 0.11, 0.05);
        break;

      case 'nearmiss':
        // Doppler-style passing whoosh + neon reward chime
        this.playNoiseSweep(2400, 340, 0.22, 2.0, 0.17);
        this.playTone(660, 990, 0.16, 'sine', 0.15, 0.02);
        this.playTone(990, 1320, 0.14, 'triangle', 0.09, 0.06);
        break;

      case 'checkpoint':
        this.playTone(523.25, 659.25, 0.16, 'triangle', 0.17);
        this.playTone(783.99, 783.99, 0.24, 'triangle', 0.16, 0.09);
        this.playTone(1046.5, 1046.5, 0.22, 'sine', 0.09, 0.16);
        break;

      case 'lap':
        this.playTone(523.25, 523.25, 0.14, 'sawtooth', 0.1, 0);
        this.playTone(659.25, 659.25, 0.14, 'triangle', 0.18, 0.09);
        this.playTone(783.99, 783.99, 0.16, 'triangle', 0.18, 0.18);
        this.playTone(1046.5, 1046.5, 0.36, 'triangle', 0.22, 0.26);
        break;

      case 'finish':
        this.duckMusic(0.25, 1.4);
        this.playTone(523.25, 523.25, 0.18, 'triangle', 0.2, 0);
        this.playTone(659.25, 659.25, 0.18, 'triangle', 0.2, 0.11);
        this.playTone(783.99, 783.99, 0.2, 'triangle', 0.22, 0.22);
        this.playTone(1046.5, 1046.5, 0.58, 'triangle', 0.25, 0.33);
        this.playTone(523.25, 523.25, 0.62, 'sine', 0.14, 0.33);
        this.playTone(1318.5, 1318.5, 0.55, 'sine', 0.12, 0.36);
        break;

      case 'hit':
        this.duckMusic(0.32, 0.5);
        // Heavy low thud + metallic crunch scrape + debris rattle
        this.playTone(150, 34, 0.28, 'sine', 0.34);
        this.playTone(125, 38, 0.22, 'sawtooth', 0.2);
        this.playNoiseSweep(2200, 700, 0.2, 1.5, 0.26);
        this.playNoiseSweep(4200, 1800, 0.12, 3.2, 0.11, 0.04);
        break;

      case 'guardrail': {
        const now = this.ctx.currentTime;
        if (now - this.lastGuardrailAt < 0.075) break;
        this.lastGuardrailAt = now;
        this.playNoiseSweep(2900, 1950, 0.065, 3.6, 0.12);
        this.playTone(980, 620, 0.055, 'square', 0.04);
        break;
      }
    }
  }

  // --- Optional Lookahead-Scheduled 116 BPM Synthwave Radio ---
  private startRadioScheduler(): void {
    if (!this.ctx || this.radioTimer !== null) return;
    this.radioNextTime = this.ctx.currentTime + 0.08;
    this.radioStep = 0;
    this.radioTimer = window.setInterval(() => this.scheduleRadio(), 40);
  }

  private stopRadioScheduler(): void {
    if (this.radioTimer !== null) {
      window.clearInterval(this.radioTimer);
      this.radioTimer = null;
    }
  }

  private scheduleRadio(): void {
    if (!this.ctx || !this.musicBus || !this.radioEnabled) return;
    const stepDur = 60 / this.bpm / 2; // 8th notes
    while (this.radioNextTime < this.ctx.currentTime + 0.14) {
      if (!this.muted && this.isPlayingAudio) {
        this.scheduleRadioStep(this.radioStep, this.radioNextTime, stepDur);
      }
      this.radioNextTime += stepDur;
      this.radioStep = (this.radioStep + 1) % 64; // 8-bar loop
    }
  }

  private scheduleRadioStep(step: number, t: number, stepDur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const bar = Math.floor(step / 8);
    const chordIdx = bar % RADIO_CHORDS.length;
    const inBar = step % 8;

    // 1) Driving 8th-note analog bassline
    const bassMidi = RADIO_BASS[chordIdx] + (inBar === 7 ? 12 : 0);
    const bassOsc = this.ctx.createOscillator();
    bassOsc.type = 'sawtooth';
    bassOsc.frequency.setValueAtTime(midiToFreq(bassMidi), t);
    const bassFilt = this.ctx.createBiquadFilter();
    bassFilt.type = 'lowpass';
    bassFilt.Q.value = 3.2;
    bassFilt.frequency.setValueAtTime(inBar % 2 === 0 ? 520 : 380, t);
    bassFilt.frequency.exponentialRampToValueAtTime(140, t + stepDur * 0.9);
    const bassGain = this.ctx.createGain();
    bassGain.gain.setValueAtTime(0.0001, t);
    bassGain.gain.linearRampToValueAtTime(inBar % 2 === 0 ? 0.24 : 0.19, t + 0.006);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.92);
    bassOsc.connect(bassFilt).connect(bassGain).connect(this.musicBus);
    bassOsc.start(t);
    bassOsc.stop(t + stepDur);

    // 2) Four-on-the-floor retro kick
    if (inBar % 2 === 0) {
      const kOsc = this.ctx.createOscillator();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(132, t);
      kOsc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      const kGain = this.ctx.createGain();
      kGain.gain.setValueAtTime(0.32, t);
      kGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      kOsc.connect(kGain).connect(this.musicBus);
      kOsc.start(t);
      kOsc.stop(t + 0.2);
    }

    // 3) Gated 80s snare on beats 2 & 4
    if ((inBar === 2 || inBar === 6) && this.noiseBuffer) {
      const sSrc = this.ctx.createBufferSource();
      sSrc.buffer = this.noiseBuffer;
      const sFilt = this.ctx.createBiquadFilter();
      sFilt.type = 'bandpass';
      sFilt.frequency.value = 1400;
      sFilt.Q.value = 0.8;
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.18, t);
      sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      sSrc.connect(sFilt).connect(sGain).connect(this.musicBus);
      sSrc.start(t, Math.random(), 0.16);
    }

    // 4) Crisp off-beat hi-hat
    if (inBar % 2 === 1 && this.noiseBuffer) {
      const hSrc = this.ctx.createBufferSource();
      hSrc.buffer = this.noiseBuffer;
      const hFilt = this.ctx.createBiquadFilter();
      hFilt.type = 'highpass';
      hFilt.frequency.value = 7200;
      const hGain = this.ctx.createGain();
      hGain.gain.setValueAtTime(0.06, t);
      hGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      hSrc.connect(hFilt).connect(hGain).connect(this.musicBus);
      hSrc.start(t, Math.random(), 0.055);
    }

    // 5) Warm breathing synthwave pad chord on bar downbeat
    if (inBar === 0) {
      const chord = RADIO_CHORDS[chordIdx];
      const padDur = stepDur * 8.1;
      for (const midi of chord) {
        const pOsc = this.ctx.createOscillator();
        pOsc.type = 'sawtooth';
        pOsc.frequency.setValueAtTime(midiToFreq(midi), t);
        pOsc.detune.value = (Math.random() - 0.5) * 14;
        const pFilt = this.ctx.createBiquadFilter();
        pFilt.type = 'lowpass';
        pFilt.frequency.value = 900;
        const pGain = this.ctx.createGain();
        pGain.gain.setValueAtTime(0.0001, t);
        pGain.gain.linearRampToValueAtTime(0.036, t + 0.25);
        pGain.gain.linearRampToValueAtTime(0.022, t + padDur * 0.8);
        pGain.gain.exponentialRampToValueAtTime(0.0001, t + padDur);
        pOsc.connect(pFilt).connect(pGain).connect(this.musicBus);
        pOsc.start(t);
        pOsc.stop(t + padDur + 0.04);
      }
    }

    // 6) Neon arpeggiator lead (gentle upper sparkle)
    const pattern = RADIO_ARP_PATTERNS[bar >= 4 ? 1 : 0];
    const arpMidi = RADIO_CHORDS[chordIdx][pattern[inBar]] + 12;
    const aOsc = this.ctx.createOscillator();
    aOsc.type = 'triangle';
    aOsc.frequency.setValueAtTime(midiToFreq(arpMidi), t);
    const aGain = this.ctx.createGain();
    aGain.gain.setValueAtTime(0.0001, t);
    aGain.gain.linearRampToValueAtTime(0.042, t + 0.01);
    aGain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.85);
    aOsc.connect(aGain).connect(this.musicBus);
    aOsc.start(t);
    aOsc.stop(t + stepDur);
  }
}
