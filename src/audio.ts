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
  throttle?: boolean;
  braking?: boolean;
  inCountdown?: boolean;
}

interface EngineProfile {
  /** Base firing fundamental at idle (Hz) */
  idleFreq: number;
  /** Redline firing fundamental (Hz) */
  redlineFreq: number;
  /** Harmonic multiplier for secondary bank / firing-order pair */
  bank2Ratio: number;
  /** Mix level for secondary oscillator bank */
  bank2Gain: number;
  /** Sub-octave body weight (cylinder thump) */
  subGain: number;
  /** Low-order harmonic fingerprint weights [h1..h16] for PeriodicWave */
  harmonics: number[];
  /** Firing pulse modulation depth on exhaust gas noise (0..1) */
  pulseDepth: number;
  /** Exhaust gas turbulence noise mix */
  raspGain: number;
  /** Exhaust rasp center frequency (idle -> redline) */
  raspBase: number;
  raspPeak: number;
  raspQ: number;
  /** Intake induction roar gain (under full throttle) */
  intakeGain: number;
  intakeBase: number;
  intakePeak: number;
  /** Low body resonance (muffler thump) */
  bodyBase: number;
  bodyPeak: number;
  /** Mid tailpipe bark formant (peaking boost) */
  barkBase: number;
  barkPeak: number;
  barkGainDb: number;
  barkQ: number;
  /** Idle cam chop LFO (muscle V8 / boxer lope) */
  lopeRate: number;
  lopeDepth: number;
  /** Asymmetric tube/header waveshaper drive */
  drive: number;
  asymmetry: number;
  /** Turbocharger whine level & pitch range */
  turboGain: number;
  turboBase: number;
  turboPeak: number;
  /** Blow-off valve / compressor surge strength */
  bovStrength: number;
  bovFlutters: number;
  /** Overrun / decel crackle aggressiveness */
  crackleStrength: number;
  /** Straight-cut gearbox whine */
  gearWhineGain: number;
  /** Upshift gear-ratio RPM drop factor (lower = wider drop) */
  shiftDropRatio: number;
  /** Shift torque-cut duration (seconds) */
  shiftCutSec: number;
  /** Redline limiter stutter rate (Hz) */
  limiterHz: number;
  /** Relative engine loudness trim */
  masterTrim: number;
}

const ENGINE_PROFILES: Record<CarId, EngineProfile> = {
  // High-revving exotic flat-plane V10 GT — piercing F1/LFA upper shriek + sharp DCT shifts
  wedge: {
    idleFreq: 58,
    redlineFreq: 248,
    bank2Ratio: 1.502, // razor-sharp fifth harmonic firing order
    bank2Gain: 0.44,
    subGain: 0.24,
    harmonics: [0.95, 0.72, 0.88, 0.46, 0.82, 0.34, 0.56, 0.24, 0.42, 0.28, 0.24, 0.16, 0.18, 0.11, 0.12, 0.08],
    pulseDepth: 0.55,
    raspGain: 0.26,
    raspBase: 520,
    raspPeak: 1950,
    raspQ: 1.9,
    intakeGain: 0.15,
    intakeBase: 980,
    intakePeak: 2850,
    bodyBase: 190,
    bodyPeak: 440,
    barkBase: 680,
    barkPeak: 1650,
    barkGainDb: 6.5,
    barkQ: 2.1,
    lopeRate: 0,
    lopeDepth: 0,
    drive: 14,
    asymmetry: 0.09,
    turboGain: 0.014,
    turboBase: 1350,
    turboPeak: 3900,
    bovStrength: 0.42,
    bovFlutters: 2,
    crackleStrength: 0.78,
    gearWhineGain: 0.018,
    shiftDropRatio: 0.72,
    shiftCutSec: 0.055,
    limiterHz: 15.5,
    masterTrim: 1.02,
  },
  // Deep cross-plane big-block V8 — chest-thumping rumble, cam chop idle & beefy decel pops
  muscle: {
    idleFreq: 31,
    redlineFreq: 136,
    bank2Ratio: 1.988, // heavy octave cross-plane growl
    bank2Gain: 0.52,
    subGain: 0.62,
    harmonics: [1.0, 0.86, 0.62, 0.52, 0.38, 0.32, 0.22, 0.16, 0.12, 0.08, 0.06, 0.04, 0.03, 0.02, 0.015, 0.01],
    pulseDepth: 0.78,
    raspGain: 0.28,
    raspBase: 260,
    raspPeak: 920,
    raspQ: 1.3,
    intakeGain: 0.11,
    intakeBase: 540,
    intakePeak: 1420,
    bodyBase: 110,
    bodyPeak: 250,
    barkBase: 360,
    barkPeak: 880,
    barkGainDb: 7.5,
    barkQ: 1.6,
    lopeRate: 4.3,
    lopeDepth: 0.32,
    drive: 24,
    asymmetry: 0.16,
    turboGain: 0.0,
    turboBase: 900,
    turboPeak: 2100,
    bovStrength: 0.0,
    bovFlutters: 0,
    crackleStrength: 1.15,
    gearWhineGain: 0.008,
    shiftDropRatio: 0.68,
    shiftCutSec: 0.09,
    limiterHz: 11.5,
    masterTrim: 1.12,
  },
  // Gritty turbo flat-4 boxer — unequal-length header throb, loud spool & "stututu" surge
  rally: {
    idleFreq: 42,
    redlineFreq: 168,
    bank2Ratio: 1.022, // classic unequal-length boxer header beat
    bank2Gain: 0.66,
    subGain: 0.42,
    harmonics: [0.98, 0.64, 0.78, 0.58, 0.44, 0.52, 0.32, 0.28, 0.22, 0.18, 0.15, 0.11, 0.09, 0.07, 0.05, 0.04],
    pulseDepth: 0.72,
    raspGain: 0.34,
    raspBase: 410,
    raspPeak: 1480,
    raspQ: 2.1,
    intakeGain: 0.17,
    intakeBase: 860,
    intakePeak: 2350,
    bodyBase: 145,
    bodyPeak: 330,
    barkBase: 510,
    barkPeak: 1220,
    barkGainDb: 6.2,
    barkQ: 2.3,
    lopeRate: 6.2,
    lopeDepth: 0.18,
    drive: 20,
    asymmetry: 0.14,
    turboGain: 0.042,
    turboBase: 1150,
    turboPeak: 4200,
    bovStrength: 1.05,
    bovFlutters: 4,
    crackleStrength: 1.05,
    gearWhineGain: 0.03,
    shiftDropRatio: 0.71,
    shiftCutSec: 0.072,
    limiterHz: 13.5,
    masterTrim: 1.05,
  },
  // Smooth 1992 JDM inline-6 twin-turbo (RB26 / 2JZ) — creamy harmonic howl + twin spool
  raijin: {
    idleFreq: 48,
    redlineFreq: 224,
    bank2Ratio: 1.499, // silky inline-6 3rd/6th firing smoothness
    bank2Gain: 0.5,
    subGain: 0.34,
    harmonics: [0.96, 0.52, 0.92, 0.38, 0.68, 0.56, 0.36, 0.24, 0.44, 0.2, 0.18, 0.22, 0.14, 0.1, 0.09, 0.06],
    pulseDepth: 0.46,
    raspGain: 0.29,
    raspBase: 460,
    raspPeak: 1760,
    raspQ: 2.0,
    intakeGain: 0.18,
    intakeBase: 920,
    intakePeak: 2700,
    bodyBase: 165,
    bodyPeak: 390,
    barkBase: 600,
    barkPeak: 1480,
    barkGainDb: 7.0,
    barkQ: 2.2,
    lopeRate: 0,
    lopeDepth: 0,
    drive: 16,
    asymmetry: 0.1,
    turboGain: 0.038,
    turboBase: 1280,
    turboPeak: 4450,
    bovStrength: 0.96,
    bovFlutters: 3,
    crackleStrength: 0.92,
    gearWhineGain: 0.015,
    shiftDropRatio: 0.74,
    shiftCutSec: 0.062,
    limiterHz: 14.8,
    masterTrim: 1.06,
  },
};

function makeAsymmetricDriveCurve(amount: number, asymmetry: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Slight DC-offset asymmetry adds rich even-order header warmth on top of odd snarl
    const shifted = x + asymmetry * (x * x - 0.35);
    curve[i] = Math.max(-1, Math.min(1, ((3 + amount) * shifted * 20 * deg) / (Math.PI + amount * Math.abs(shifted))));
  }
  return curve;
}

function buildEngineWave(ctx: AudioContext, harmonics: number[]): PeriodicWave {
  const real = new Float32Array(harmonics.length + 1);
  const imag = new Float32Array(harmonics.length + 1);
  // Subtle phase staggering keeps the crest factor realistic & woody instead of buzzy
  for (let i = 0; i < harmonics.length; i++) {
    const w = harmonics[i];
    const phase = i * 0.55;
    real[i + 1] = w * Math.sin(phase) * 0.35;
    imag[i + 1] = w * Math.cos(phase);
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createStreetReverbIR(ctx: AudioContext, duration = 0.28): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * duration);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, 3.1);
      // Slight early slapback off asphalt/guardrails + diffuse tail
      const slap = i === Math.floor(ctx.sampleRate * (ch === 0 ? 0.032 : 0.041)) ? 0.45 : 0;
      d[i] = ((Math.random() * 2 - 1) * env * 0.36 + slap) * (1 - 0.35 * t);
    }
  }
  return ir;
}

const GEAR_THRESHOLDS = [12.5, 22.5, 33, 44.5, 57, 82]; // m/s upshift speeds (6-speed box)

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
 * - Soft master dynamics compressor, subtle stereo street/wall slapback reverb, & SFX / Radio buses
 * - Realistic per-car engines built from custom PeriodicWave firing-order harmonics,
 *   firing-pulse-modulated exhaust gas turbulence, intake induction roar, and 3-band formant shaping
 * - Inertia-driven 6-speed gearbox with torque-cut upshifts, downshift rev-match blips,
 *   redline limiter stutter, straight-cut gear whine, and organic overrun crackle-pops
 * - Refined twin/single turbocharger spool whine + compressor-surge BOV flutter
 * - Dry/wet drift tire screech, wind rush, boost pad sub-drop, Doppler near-miss & collisions
 * - Optional lookahead-scheduled 116 BPM synthwave radio loop
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private carWaves: Partial<Record<CarId, PeriodicWave>> = {};

  // Rain & wind continuous layers
  private rainGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Tire screech continuous layer
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechToneOsc: OscillatorNode | null = null;
  private screechToneGain: GainNode | null = null;

  // Multi-layer engine synth
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engOsc2Gain: GainNode | null = null;
  private engSubOsc: OscillatorNode | null = null;
  private engSubGain: GainNode | null = null;
  private engLfo: OscillatorNode | null = null;
  private engLfoGain: GainNode | null = null;
  private engLfoPitchGain: GainNode | null = null;
  private engPulseOsc: OscillatorNode | null = null;
  private engPulseModGain: GainNode | null = null;
  private engRaspFilter: BiquadFilterNode | null = null;
  private engRaspGain: GainNode | null = null;
  private engIntakeFilter: BiquadFilterNode | null = null;
  private engIntakeGain: GainNode | null = null;
  private engShaper: WaveShaperNode | null = null;
  private engBodyFilter: BiquadFilterNode | null = null;
  private engBarkFilter: BiquadFilterNode | null = null;
  private engHighShelf: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;
  private engReverbSend: GainNode | null = null;

  // Turbocharger & straight-cut gearbox whine
  private turboOsc: OscillatorNode | null = null;
  private turboFilter: BiquadFilterNode | null = null;
  private turboGain: GainNode | null = null;
  private gearWhineOsc: OscillatorNode | null = null;
  private gearWhineGain: GainNode | null = null;

  // State tracking
  private muted = false;
  private radioEnabled = false;
  private activeCarId: CarId | null = null;
  private prevGear = 1;
  private simRpm = 0.08;
  private smoothLoad = 0;
  private prevBoosting = false;
  private prevThrottleHigh = false;
  private lastBovAt = 0;
  private lastGuardrailAt = 0;
  private lastShiftAt = 0;
  private lastDownshiftAt = 0;
  private lastCrackleAt = 0;
  private boostLevel = 0;
  private isPlayingAudio = false;
  private lastUpdateNow = 0;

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

      // Master dynamics compressor keeps dense racing SFX punchy without clipping
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -9;
      comp.knee.value = 12;
      comp.ratio.value = 4.2;
      comp.attack.value = 0.003;
      comp.release.value = 0.13;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.62;
      comp.connect(master).connect(ctx.destination);
      this.masterGain = master;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 1.0;
      sfxBus.connect(comp);
      this.sfxBus = sfxBus;

      // Subtle stereo slapback reverb simulating open-highway walls & exhaust body
      const convolver = ctx.createConvolver();
      convolver.buffer = createStreetReverbIR(ctx, 0.28);
      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.18;
      reverbSend.connect(convolver).connect(comp);
      this.reverbSend = reverbSend;

      const musicBus = ctx.createGain();
      musicBus.gain.value = this.radioEnabled ? 0.3 : 0;
      musicBus.connect(comp);
      this.musicBus = musicBus;

      // Shared 2.5s white-noise buffer (rain, wind, tires, BOV, drums, crashes)
      const bufLen = Math.floor(ctx.sampleRate * 2.5);
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      // Shared 2.5s warm pink-weighted noise buffer for organic exhaust gas turbulence & intake roar
      const pBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const pd = pBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        pd[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.9));
      }
      this.pinkNoiseBuffer = pBuf;

      // Pre-build custom PeriodicWave harmonic fingerprints for every car
      (Object.keys(ENGINE_PROFILES) as CarId[]).forEach((id) => {
        this.carWaves[id] = buildEngineWave(ctx, ENGINE_PROFILES[id].harmonics);
      });

      // 1) Rain ambiance
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 1250;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(rainGain).connect(sfxBus);
      rainSrc.start();
      this.rainGain = rainGain;

      // 2) 100+ mph wind rush
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = pBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 460;
      windFilter.Q.value = 0.85;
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
      scFilter.Q.value = 4.6;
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

      // 4) Engine core: 2 custom PeriodicWave cylinder banks + sub-octave + cam lope LFO
      const engOsc1 = ctx.createOscillator();
      const engOsc2 = ctx.createOscillator();
      const engSubOsc = ctx.createOscillator();
      const engOsc2Gain = ctx.createGain();
      engOsc2Gain.gain.value = 0.48;
      const engSubGain = ctx.createGain();
      engSubGain.gain.value = 0.35;

      // Firing-pulse-modulated exhaust gas turbulence (eliminates flat MIDI-synth tone!)
      const raspSrc = ctx.createBufferSource();
      raspSrc.buffer = pBuf;
      raspSrc.loop = true;
      const engRaspFilter = ctx.createBiquadFilter();
      engRaspFilter.type = 'bandpass';
      engRaspFilter.frequency.value = 600;
      engRaspFilter.Q.value = 1.8;
      const engPulseBus = ctx.createGain();
      engPulseBus.gain.value = 0.55;
      const engPulseOsc = ctx.createOscillator();
      engPulseOsc.type = 'triangle';
      engPulseOsc.frequency.value = 50;
      const engPulseModGain = ctx.createGain();
      engPulseModGain.gain.value = 0.4;
      engPulseOsc.connect(engPulseModGain).connect(engPulseBus.gain);
      const engRaspGain = ctx.createGain();
      engRaspGain.gain.value = 0.22;
      raspSrc.connect(engRaspFilter).connect(engPulseBus).connect(engRaspGain);

      // Separate air-intake induction howl (opens under full throttle / boost)
      const intakeSrc = ctx.createBufferSource();
      intakeSrc.buffer = pBuf;
      intakeSrc.loop = true;
      const engIntakeFilter = ctx.createBiquadFilter();
      engIntakeFilter.type = 'bandpass';
      engIntakeFilter.frequency.value = 1200;
      engIntakeFilter.Q.value = 1.5;
      const engIntakeGain = ctx.createGain();
      engIntakeGain.gain.value = 0;
      intakeSrc.connect(engIntakeFilter).connect(engIntakeGain);

      // Warm asymmetric waveshaper -> 3-band exhaust formant shaping (body -> bark -> presence)
      const engShaper = ctx.createWaveShaper();
      engShaper.oversample = '2x';

      const engBodyFilter = ctx.createBiquadFilter();
      engBodyFilter.type = 'lowpass';
      engBodyFilter.frequency.value = 820;
      engBodyFilter.Q.value = 1.1;

      const engBarkFilter = ctx.createBiquadFilter();
      engBarkFilter.type = 'peaking';
      engBarkFilter.frequency.value = 720;
      engBarkFilter.Q.value = 2.0;
      engBarkFilter.gain.value = 6.5;

      const engHighShelf = ctx.createBiquadFilter();
      engHighShelf.type = 'highshelf';
      engHighShelf.frequency.value = 2800;
      engHighShelf.gain.value = -5.5; // keeps harmonics silky instead of harsh digital fizz

      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      const engReverbSend = ctx.createGain();
      engReverbSend.gain.value = 0.22;

      // Cam-chop idle LFO (subtle filter & pitch wobble for V8 / boxer character)
      const engLfo = ctx.createOscillator();
      engLfo.type = 'sine';
      engLfo.frequency.value = 4.4;
      const engLfoGain = ctx.createGain();
      engLfoGain.gain.value = 0;
      const engLfoPitchGain = ctx.createGain();
      engLfoPitchGain.gain.value = 0;
      engLfo.connect(engLfoGain).connect(engBodyFilter.frequency);
      engLfo.connect(engLfoPitchGain).connect(engOsc1.detune);

      engOsc1.connect(engShaper);
      engOsc2.connect(engOsc2Gain).connect(engShaper);
      engSubOsc.connect(engSubGain).connect(engShaper);
      engRaspGain.connect(engShaper);
      engShaper.connect(engBodyFilter).connect(engBarkFilter).connect(engHighShelf).connect(engGain);
      engIntakeGain.connect(engGain);
      engGain.connect(sfxBus);
      engGain.connect(engReverbSend).connect(convolver);

      engOsc1.start();
      engOsc2.start();
      engSubOsc.start();
      engPulseOsc.start();
      raspSrc.start();
      intakeSrc.start();
      engLfo.start();

      this.engOsc1 = engOsc1;
      this.engOsc2 = engOsc2;
      this.engOsc2Gain = engOsc2Gain;
      this.engSubOsc = engSubOsc;
      this.engSubGain = engSubGain;
      this.engLfo = engLfo;
      this.engLfoGain = engLfoGain;
      this.engLfoPitchGain = engLfoPitchGain;
      this.engPulseOsc = engPulseOsc;
      this.engPulseModGain = engPulseModGain;
      this.engRaspFilter = engRaspFilter;
      this.engRaspGain = engRaspGain;
      this.engIntakeFilter = engIntakeFilter;
      this.engIntakeGain = engIntakeGain;
      this.engShaper = engShaper;
      this.engBodyFilter = engBodyFilter;
      this.engBarkFilter = engBarkFilter;
      this.engHighShelf = engHighShelf;
      this.engGain = engGain;
      this.engReverbSend = engReverbSend;

      // 5) Refined turbocharger spool whistle (bandpass-softened so it never grates)
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'triangle';
      turboOsc.frequency.value = 1200;
      const turboFilter = ctx.createBiquadFilter();
      turboFilter.type = 'bandpass';
      turboFilter.frequency.value = 1800;
      turboFilter.Q.value = 1.6;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboFilter).connect(turboGain).connect(sfxBus);
      turboOsc.start();
      this.turboOsc = turboOsc;
      this.turboFilter = turboFilter;
      this.turboGain = turboGain;

      // 6) Straight-cut transmission gear whine (speed-linked motorsport layer)
      const gearWhineOsc = ctx.createOscillator();
      gearWhineOsc.type = 'sine';
      gearWhineOsc.frequency.value = 340;
      const gearWhineGain = ctx.createGain();
      gearWhineGain.gain.value = 0;
      gearWhineOsc.connect(gearWhineGain).connect(sfxBus);
      gearWhineOsc.start();
      this.gearWhineOsc = gearWhineOsc;
      this.gearWhineGain = gearWhineGain;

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
      !this.engOsc2Gain ||
      !this.engSubOsc ||
      !this.engSubGain ||
      !this.engLfo ||
      !this.engShaper ||
      !this.engBarkFilter ||
      !this.engRaspFilter ||
      !this.engPulseModGain
    ) {
      return;
    }
    this.activeCarId = carId;
    const p = ENGINE_PROFILES[carId];
    const wave = this.carWaves[carId];
    if (wave) {
      this.engOsc1.setPeriodicWave(wave);
      this.engOsc2.setPeriodicWave(wave);
    }
    this.engOsc2Gain.gain.value = p.bank2Gain;
    this.engSubOsc.type = 'triangle';
    this.engSubGain.gain.value = p.subGain;
    this.engShaper.curve = makeAsymmetricDriveCurve(p.drive, p.asymmetry);
    this.engBarkFilter.gain.value = p.barkGainDb;
    this.engBarkFilter.Q.value = p.barkQ;
    this.engRaspFilter.Q.value = p.raspQ;
    this.engPulseModGain.gain.value = 0.45 * p.pulseDepth;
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
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.62, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  public toggleRadio(): boolean {
    this.radioEnabled = !this.radioEnabled;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.radioEnabled ? 0.3 : 0, this.ctx.currentTime, 0.08);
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
        const lo = g === 0 ? 0 : GEAR_THRESHOLDS[g - 1] * 0.62;
        const hi = GEAR_THRESHOLDS[g];
        const norm = Math.max(0.06, Math.min(1.0, (speed - lo) / Math.max(4, hi - lo)));
        return { gear: g + 1, rpmNorm: norm };
      }
    }
    return { gear: 6, rpmNorm: Math.min(1.06, 0.72 + (speed - 57) / 40) };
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
      !this.engPulseOsc ||
      !this.engLfoGain ||
      !this.engLfoPitchGain ||
      !this.engRaspFilter ||
      !this.engRaspGain ||
      !this.engIntakeFilter ||
      !this.engIntakeGain ||
      !this.engBodyFilter ||
      !this.engBarkFilter ||
      !this.engHighShelf ||
      !this.engGain ||
      !this.engReverbSend ||
      !this.turboOsc ||
      !this.turboFilter ||
      !this.turboGain ||
      !this.gearWhineOsc ||
      !this.gearWhineGain
    ) {
      return;
    }

    if (this.activeCarId !== input.carId) {
      this.applyCarProfile(input.carId);
    }

    const now = this.ctx.currentTime;
    const dt = this.lastUpdateNow > 0 ? Math.min(0.08, Math.max(0.004, now - this.lastUpdateNow)) : 0.016;
    this.lastUpdateNow = now;
    const p = ENGINE_PROFILES[input.carId];

    // Infer throttle/brake if caller didn't pass explicit flags
    const throttleOn = input.throttle ?? (input.boosting || input.accel > 0.25);
    const brakingOn = input.braking ?? input.accel < -5.5;
    const rawLoad = !input.playing
      ? 0
      : input.boosting
        ? 1.0
        : throttleOn
          ? 0.78 + Math.min(0.22, Math.max(0, input.accel) / 28)
          : brakingOn
            ? 0.06
            : 0.14;
    this.smoothLoad += (rawLoad - this.smoothLoad) * Math.min(1, dt * (rawLoad > this.smoothLoad ? 14 : 9));

    // 6-speed gearbox & inertia-driven tachometer
    const { gear, rpmNorm: wheelRpm } = this.computeGear(input.speed);
    const gridRevTarget = input.inCountdown && throttleOn ? 0.62 + 0.06 * Math.sin(now * 28) : 0.04;
    const targetRpm =
      input.speed < 0.8 ? gridRevTarget : Math.min(1.06, wheelRpm + (throttleOn ? 0.035 : -0.02));

    // Upshift event (with crisp torque-cut dip & car-specific shift bark / BOV)
    if (input.playing && input.speed > 10 && gear > this.prevGear && now - this.lastShiftAt > 0.26) {
      this.lastShiftAt = now;
      this.simRpm = Math.max(0.32, this.simRpm * p.shiftDropRatio);
      if (this.smoothLoad > 0.48 && p.bovStrength > 0.55) {
        this.playBlowOff(p.bovStrength * 0.52, Math.max(2, p.bovFlutters - 1));
      } else {
        this.playShiftBark(input.carId, Math.max(0.45, this.smoothLoad));
      }
    }

    // Downshift rev-match blip under braking
    if (input.playing && input.speed > 10 && gear < this.prevGear && now - this.lastDownshiftAt > 0.34) {
      this.lastDownshiftAt = now;
      if (brakingOn || this.smoothLoad < 0.35) {
        this.simRpm = Math.min(0.95, this.simRpm + 0.16);
        this.playExhaustPop(p.crackleStrength * 0.72, 0, input.carId === 'muscle' ? 0.78 : 1.1);
      }
    }
    this.prevGear = gear;

    // Smooth tachometer inertia (quicker spin-up than coast-down)
    const rpmRate = targetRpm > this.simRpm ? 11.5 : 6.8;
    this.simRpm += (targetRpm - this.simRpm) * Math.min(1, dt * rpmRate);

    // Subtle redline rev-limiter bounce when flat-out near the top of 6th
    const hittingLimiter = input.playing && this.simRpm > 0.96 && (throttleOn || input.boosting);
    const limiterGate = hittingLimiter ? (Math.sin(now * Math.PI * 2 * p.limiterHz) > -0.35 ? 1 : 0.42) : 1;

    // Torque-cut dip right after an upshift
    const sinceShift = now - this.lastShiftAt;
    const shiftCut = sinceShift < p.shiftCutSec ? 0.32 + 0.68 * (sinceShift / p.shiftCutSec) : 1;

    // Turbo spool level
    const targetBoost = input.playing
      ? Math.min(1, Math.max(0, (this.smoothLoad * this.simRpm - 0.16) * 1.38 + (input.boosting ? 0.65 : 0)))
      : 0;
    this.boostLevel += (targetBoost - this.boostLevel) * Math.min(1, dt * (targetBoost > this.boostLevel ? 6.5 : 10));

    // Lift-off BOV flutter + organic overrun exhaust crackle-pops
    const throttleHigh = input.playing && input.speed > 15 && (input.boosting || throttleOn);
    if (
      ((this.prevBoosting && !input.boosting) || (this.prevThrottleHigh && !throttleHigh && this.simRpm > 0.52)) &&
      now - this.lastBovAt > 0.42
    ) {
      this.lastBovAt = now;
      if (p.bovStrength > 0.35 && this.boostLevel > 0.32) {
        this.playBlowOff(p.bovStrength, p.bovFlutters);
      }
      if (p.crackleStrength > 0.35) {
        this.triggerOverrunCrackles(p.crackleStrength, input.carId === 'muscle' ? 0.72 : 1.05);
      }
    }
    // Occasional gentle overrun pop while coasting/braking from high RPM
    if (
      input.playing &&
      !throttleHigh &&
      !input.boosting &&
      this.simRpm > 0.56 &&
      input.speed > 18 &&
      now - this.lastCrackleAt > 0.24 &&
      Math.random() < dt * (2.6 * p.crackleStrength)
    ) {
      this.lastCrackleAt = now;
      this.playExhaustPop(p.crackleStrength * (0.38 + Math.random() * 0.42), 0, input.carId === 'muscle' ? 0.72 : 1.08);
    }
    this.prevBoosting = input.boosting;
    this.prevThrottleHigh = throttleHigh;

    // Engine frequencies (non-linear slight curve makes top-end scream feel thrilling!)
    const rpmCurve = Math.pow(Math.max(0.02, Math.min(1.06, this.simRpm)), 1.08);
    const basePitch =
      p.idleFreq +
      (p.redlineFreq - p.idleFreq) * rpmCurve +
      (input.boosting ? 22 : 0) +
      (hittingLimiter ? Math.sin(now * 90) * 5.5 : 0);

    this.engOsc1.frequency.setTargetAtTime(basePitch, now, 0.028);
    this.engOsc2.frequency.setTargetAtTime(basePitch * p.bank2Ratio, now, 0.028);
    this.engSubOsc.frequency.setTargetAtTime(basePitch * 0.5, now, 0.032);
    this.engPulseOsc.frequency.setTargetAtTime(basePitch * 1.0, now, 0.03);

    // Exhaust gas turbulence rasp tracks firing pitch & opens aggressively under load
    const raspFreq = p.raspBase + (p.raspPeak - p.raspBase) * (0.6 * rpmCurve + 0.4 * this.smoothLoad);
    this.engRaspFilter.frequency.setTargetAtTime(raspFreq, now, 0.04);
    this.engRaspGain.gain.setTargetAtTime(
      p.raspGain * (0.42 + 0.85 * this.smoothLoad + (input.boosting ? 0.28 : 0)),
      now,
      0.04
    );

    // Air-intake induction howl (subtle while cruising, throaty scream on full throttle/Nitro!)
    const intakeFreq = p.intakeBase + (p.intakePeak - p.intakeBase) * rpmCurve;
    this.engIntakeFilter.frequency.setTargetAtTime(intakeFreq, now, 0.05);
    this.engIntakeGain.gain.setTargetAtTime(
      input.playing ? p.intakeGain * (0.12 + 0.9 * this.smoothLoad * this.smoothLoad + (input.boosting ? 0.4 : 0)) : 0,
      now,
      0.05
    );

    // 3-band formant shaping: body opens smoothly, bark swells under load, highs breathe on throttle
    const bodyCutoff =
      p.bodyBase + (p.bodyPeak - p.bodyBase) * (0.35 * rpmCurve + 0.65 * this.smoothLoad) + 640 * rpmCurve;
    this.engBodyFilter.frequency.setTargetAtTime(Math.min(5400, bodyCutoff * 2.15), now, 0.045);

    const barkFreq = p.barkBase + (p.barkPeak - p.barkBase) * rpmCurve;
    this.engBarkFilter.frequency.setTargetAtTime(barkFreq, now, 0.045);
    this.engBarkFilter.gain.setTargetAtTime(p.barkGainDb * (0.45 + 0.65 * this.smoothLoad), now, 0.06);

    this.engHighShelf.gain.setTargetAtTime(-7.5 + 4.8 * this.smoothLoad + (input.boosting ? 2.0 : 0), now, 0.06);

    // Muscle/boxer idle cam chop fades out naturally above ~35% RPM
    const idleFade = Math.max(0, 1 - this.simRpm * 2.4);
    this.engLfoGain.gain.setTargetAtTime(input.playing ? p.lopeDepth * bodyCutoff * 0.65 * idleFade : 0, now, 0.06);
    this.engLfoPitchGain.gain.setTargetAtTime(input.playing ? p.lopeDepth * 42 * idleFade : 0, now, 0.06);

    // Front-and-center engine mix (no longer drowned by wind/tires!)
    const baseEngVol =
      input.speed < 0.8
        ? input.inCountdown && throttleOn
          ? 0.21
          : 0.115 // rich tactile idle purr
        : 0.19 + 0.145 * this.smoothLoad + 0.05 * rpmCurve + (input.boosting ? 0.05 : 0);
    const engVol = input.playing ? baseEngVol * p.masterTrim * shiftCut * limiterGate : 0;
    this.engGain.gain.setTargetAtTime(engVol, now, 0.032);
    this.engReverbSend.gain.setTargetAtTime(0.18 + 0.08 * rpmCurve, now, 0.08);

    // Refined turbocharger spool whistle
    const turboFreq = p.turboBase + (p.turboPeak - p.turboBase) * this.boostLevel + (input.boosting ? 420 : 0);
    this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.05);
    this.turboFilter.frequency.setTargetAtTime(turboFreq * 1.05, now, 0.05);
    this.turboGain.gain.setTargetAtTime(input.playing ? p.turboGain * this.boostLevel : 0, now, 0.06);

    // Straight-cut motorsport transmission whine (scales cleanly with speed)
    const speedNorm = Math.max(0, Math.min(1.2, input.speed / 72));
    this.gearWhineOsc.frequency.setTargetAtTime(260 + 980 * speedNorm, now, 0.06);
    this.gearWhineGain.gain.setTargetAtTime(
      input.playing && input.speed > 8 ? p.gearWhineGain * speedNorm * (0.55 + 0.45 * this.smoothLoad) : 0,
      now,
      0.08
    );

    // Rain ambiance (sits softly under the engine)
    this.rainGain.gain.setTargetAtTime(input.playing ? input.rain * 0.085 : 0, now, 0.12);

    // Dynamic drift tire screech (dry rubber squeal vs wet asphalt hiss)
    const slip = Math.max(0, Math.min(1, (Math.abs(input.slide) - 0.24) / 0.85));
    const speedGate = Math.min(1, Math.max(0, (input.speed - 12) / 14));
    const wet = Math.max(input.wetness, input.rain);
    const screechAmt = input.playing ? slip * speedGate : 0;

    this.screechFilter.frequency.setTargetAtTime(1920 - wet * 900 + slip * 340, now, 0.05);
    this.screechFilter.Q.setTargetAtTime(5.2 - wet * 3.7, now, 0.08);
    this.screechGain.gain.setTargetAtTime(screechAmt * (0.11 - wet * 0.025), now, 0.04);

    this.screechToneOsc.frequency.setTargetAtTime(1680 + slip * 460 + Math.sin(now * 27) * 32, now, 0.04);
    this.screechToneGain.gain.setTargetAtTime(screechAmt * (1 - wet * 0.85) * 0.018, now, 0.04);

    // Balanced 100+ mph wind rush (sense of speed without masking the exhaust!)
    const windRatio = Math.max(0, Math.min(1.15, (input.speed - 28) / 46));
    const windEnergy = windRatio * windRatio * (1 + input.drafting * 0.35 + (input.boosting ? 0.25 : 0));
    this.windFilter.frequency.setTargetAtTime(360 + windRatio * 1080 + (input.boosting ? 280 : 0), now, 0.09);
    this.windGain.gain.setTargetAtTime(input.playing ? Math.min(0.115, windEnergy * 0.082) : 0, now, 0.1);
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainLevel = 0.2,
    delay = 0,
    withReverb = false
  ): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainLevel, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g).connect(this.sfxBus);
    if (withReverb && this.reverbSend) g.connect(this.reverbSend);
    osc.start(t0);
    osc.stop(t0 + duration + 0.025);
  }

  private playNoiseSweep(
    fStart: number,
    fEnd: number,
    duration: number,
    q: number,
    gainLevel: number,
    delay = 0,
    usePink = false,
    withReverb = false
  ): void {
    const buffer = usePink ? this.pinkNoiseBuffer : this.noiseBuffer;
    if (!this.ctx || !this.sfxBus || !buffer || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(Math.max(60, fStart), t0);
    bp.frequency.exponentialRampToValueAtTime(Math.max(60, fEnd), t0 + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainLevel, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(bp).connect(g).connect(this.sfxBus);
    if (withReverb && this.reverbSend) g.connect(this.reverbSend);
    src.start(t0, Math.random() * 1.2, duration + 0.03);
  }

  private playBlowOff(strength = 1, flutters = 3): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const s = Math.min(1.15, Math.max(0.2, strength));
    // Initial pressurized release ("tsssh") + rhythmic compressor surge ("tu-tu-tu")
    this.playNoiseSweep(3800, 1650, 0.11, 2.2, 0.11 * s, 0, false, true);
    for (let i = 0; i < flutters; i++) {
      const decay = Math.pow(0.68, i + 1);
      this.playNoiseSweep(2950 - i * 320, 1180 - i * 140, 0.068, 3.8, 0.088 * s * decay, 0.078 + i * 0.068, false, true);
    }
  }

  private playShiftBark(carId: CarId, load = 0.8): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const s = Math.min(1, Math.max(0.3, load));
    if (carId === 'wedge' || carId === 'raijin') {
      // Crisp DCT / twin-turbo upshift ignition-cut bark ("BRRRT")
      this.playNoiseSweep(1350, 420, 0.075, 1.5, 0.15 * s, 0.012, true, true);
      this.playTone(170, 68, 0.065, 'sawtooth', 0.11 * s, 0.01, true);
    } else if (carId === 'muscle') {
      // Deep big-block shift thump + exhaust blast
      this.playTone(115, 42, 0.11, 'sawtooth', 0.16 * s, 0.015, true);
      this.playNoiseSweep(680, 180, 0.1, 1.1, 0.14 * s, 0.01, true, true);
    } else {
      // Gritty rally pop
      this.playExhaustPop(0.95 * s, 0.01, 1.0);
    }
  }

  private triggerOverrunCrackles(strength: number, pitchScale = 1.0): void {
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const delay = 0.03 + i * (0.075 + Math.random() * 0.06);
      this.playExhaustPop(strength * (0.5 + Math.random() * 0.45), delay, pitchScale * (0.9 + Math.random() * 0.25));
    }
  }

  private playExhaustPop(strength = 0.7, delay = 0, pitchScale = 1.0): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const s = Math.min(1.2, Math.max(0.2, strength));
    this.playTone(135 * pitchScale, 46 * pitchScale, 0.068, 'sawtooth', 0.125 * s, delay, true);
    this.playNoiseSweep(1150 * pitchScale, 250 * pitchScale, 0.058, 1.35, 0.11 * s, delay + 0.004, true, true);
  }

  private duckMusic(amount = 0.35, recoverSec = 0.45): void {
    if (!this.ctx || !this.musicBus || !this.radioEnabled) return;
    const now = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(0.3 * amount, now);
    this.musicBus.gain.setTargetAtTime(0.3, now + 0.08, recoverSec * 0.4);
  }

  public playEvent(kind: SimState['eventSound']): void {
    if (kind === 'none' || !this.ctx || this.muted) return;
    switch (kind) {
      case 'countdown':
        this.playTone(440, 440, 0.13, 'square', 0.095);
        this.playTone(880, 880, 0.08, 'triangle', 0.055);
        break;

      case 'go':
        this.playTone(523.25, 1046.5, 0.28, 'sawtooth', 0.11);
        this.playTone(880, 1174.66, 0.32, 'triangle', 0.16);
        this.playNoiseSweep(800, 3200, 0.26, 1.2, 0.08, 0, false, true);
        break;

      case 'boost':
        // Nitro ignition punch + flame whoosh
        this.playTone(140, 48, 0.24, 'sine', 0.24, 0, true);
        this.playTone(220, 720, 0.34, 'sawtooth', 0.09, 0, true);
        this.playNoiseSweep(580, 3200, 0.42, 1.5, 0.16, 0, true, true);
        break;

      case 'pad':
        // Boost Pad signature sub-drop + electric synthwave fifth chime
        this.playTone(165, 36, 0.44, 'sine', 0.34, 0, true);
        this.playTone(110, 48, 0.32, 'triangle', 0.16);
        this.playNoiseSweep(900, 4200, 0.38, 2.0, 0.16, 0, false, true);
        this.playTone(523.25, 523.25, 0.14, 'triangle', 0.11, 0.02);
        this.playTone(783.99, 1046.5, 0.24, 'sine', 0.12, 0.07);
        break;

      case 'driftTurbo':
        this.playBlowOff(0.85, 3);
        this.playExhaustPop(0.8, 0.01, 1.05);
        this.playTone(260, 680, 0.22, 'triangle', 0.13);
        this.playTone(784, 1174, 0.18, 'sine', 0.09, 0.05);
        break;

      case 'nearmiss':
        // Doppler passing whoosh + subtle chime
        this.playNoiseSweep(2400, 320, 0.24, 1.8, 0.16, 0, true, true);
        this.playTone(660, 990, 0.14, 'sine', 0.12, 0.02);
        this.playTone(990, 1320, 0.12, 'triangle', 0.075, 0.06);
        break;

      case 'checkpoint':
        this.playTone(523.25, 659.25, 0.16, 'triangle', 0.15);
        this.playTone(783.99, 783.99, 0.24, 'triangle', 0.14, 0.09);
        this.playTone(1046.5, 1046.5, 0.22, 'sine', 0.08, 0.16);
        break;

      case 'lap':
        this.playTone(523.25, 523.25, 0.14, 'sawtooth', 0.09, 0);
        this.playTone(659.25, 659.25, 0.14, 'triangle', 0.16, 0.09);
        this.playTone(783.99, 783.99, 0.16, 'triangle', 0.16, 0.18);
        this.playTone(1046.5, 1046.5, 0.36, 'triangle', 0.2, 0.26);
        break;

      case 'finish':
        this.duckMusic(0.25, 1.4);
        this.playTone(523.25, 523.25, 0.18, 'triangle', 0.18, 0);
        this.playTone(659.25, 659.25, 0.18, 'triangle', 0.18, 0.11);
        this.playTone(783.99, 783.99, 0.2, 'triangle', 0.2, 0.22);
        this.playTone(1046.5, 1046.5, 0.58, 'triangle', 0.22, 0.33);
        this.playTone(523.25, 523.25, 0.62, 'sine', 0.12, 0.33);
        this.playTone(1318.5, 1318.5, 0.55, 'sine', 0.1, 0.36);
        break;

      case 'hit':
        this.duckMusic(0.32, 0.5);
        this.playTone(150, 34, 0.28, 'sine', 0.32, 0, true);
        this.playTone(125, 38, 0.22, 'sawtooth', 0.18, 0, true);
        this.playNoiseSweep(2200, 700, 0.2, 1.5, 0.24, 0, false, true);
        this.playNoiseSweep(4200, 1800, 0.12, 3.2, 0.1, 0.04, false, true);
        break;

      case 'guardrail': {
        const now = this.ctx.currentTime;
        if (now - this.lastGuardrailAt < 0.075) break;
        this.lastGuardrailAt = now;
        this.playNoiseSweep(2900, 1950, 0.065, 3.6, 0.11, 0, false, true);
        this.playTone(980, 620, 0.055, 'square', 0.036);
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
