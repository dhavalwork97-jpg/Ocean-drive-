import {
  DT,
  GO_TIME,
  RIVAL_DEFS,
  getRoadBounds,
  oncomingDistance,
  oncomingX,
} from './config';
import type { BoostPadDef, CarSpec, OncomingDef, RaceModeDef, RivalState, SimState, WeatherMode } from './types';

function createInitialRivals(): RivalState[] {
  return RIVAL_DEFS.map((r) => ({
    d: r.d0,
    x: r.x,
    vx: 0,
    v: 0,
    targetX: r.x,
    heading: 0,
    braking: false,
    hitAt: -999,
    wreck: 0,
    shovedAt: -999,
    aggro: false,
    done: 0,
  }));
}

export function createFreshState(): SimState {
  return {
    i: 0,
    v: 0,
    x: 3,
    vx: 0,
    d: 0,
    cx: 3,
    a: 0,
    lag: 0,
    lane: 3,
    done: 0,
    place: 0,
    hitAt: -999,
    slide: 0,
    steer: 0,
    heading: 0,
    yawRate: 0,
    roll: 0,
    pitch: 0,
    nitro: 35,
    boosting: false,
    padBoostTimer: 0,
    driftTurboTimer: 0,
    driftCharge: 0,
    wasDrifting: false,
    drift: 0,
    driftTime: 0,
    neutralTime: 0,
    brakeHeld: false,
    drafting: 0,
    lastPadIdx: -1,
    nearMisses: 0,
    takedowns: 0,
    combo: 1,
    comboTimer: 0,
    score: 0,
    maxSpeed: 0,
    lastNearMissAt: -999,
    lap: 1,
    lapStartTime: GO_TIME,
    bestLap: 0,
    checkpoint: 0,
    eventText: '',
    eventTimer: 0,
    eventSound: 'none',
    rivals: createInitialRivals(),
    impacts: [],
    hitStopTimer: 0,
  };
}

export interface SimulationContext {
  curvature: (d: number) => number;
  pace: number;
  roadWidth: number;
  mode: RaceModeDef;
  carSpec: CarSpec;
  boostPads: BoostPadDef[];
  oncoming: OncomingDef[];
  modeAt: (d: number) => WeatherMode;
  rec: number[];
  driven: boolean;
}

function autoDrive(s: SimState, t: number, ctx: SimulationContext): { x: number; brake: boolean; boost: boolean } {
  const bounds = getRoadBounds(ctx.roadWidth);
  const hit = (d: number, x0: number, x: number, a: number, b: number) =>
    d - s.d > a && d - s.d < b && Math.abs(x0 - x) < 2.05;
  const near = (x: number, a: number, b: number) =>
    s.rivals.some((rv) => hit(rv.d, rv.x, x, a, b)) ||
    ctx.oncoming.some((c) => hit(oncomingDistance(c, t), oncomingX(c, ctx.roadWidth), x, a, c.v < 0 ? b * 2 : b));

  const pad = ctx.boostPads.find((p) => p.d > s.d + 5 && p.d < s.d + 55 && !near(p.x, -4, 40));
  if (pad) s.lane = pad.x;
  else if (near(s.lane, -6, 42)) {
    const lane = bounds.trafficLaneX * 0.92;
    const open = [0, lane, -lane, bounds.rivalClamp * 0.85, -bounds.rivalClamp * 0.85].find((x) => !near(x, -6, 42));
    if (open !== undefined) s.lane = open;
  }
  const boost = s.nitro > 60 && Math.abs(ctx.curvature(s.d + s.v)) * s.v * s.v < 6 && !near(s.x, 0, 18);
  return {
    x: s.lane,
    brake:
      Math.abs(ctx.curvature(s.d + s.v)) * s.v * s.v > 9.5 ||
      (s.v > 18 && near(s.x, 0, 8 + s.v * 0.5)),
    boost,
  };
}

function stepRivals(s: SimState, i: number, t: number, ctx: SimulationContext): void {
  if (t < GO_TIME) return;
  const bounds = getRoadBounds(ctx.roadWidth);
  const candidates = [0, -bounds.trafficLaneX * 0.92, bounds.trafficLaneX * 0.92, -bounds.rivalClamp * 0.85, bounds.rivalClamp * 0.85];
  for (let idx = 0; idx < s.rivals.length; idx++) {
    const rv = s.rivals[idx];
    const def = RIVAL_DEFS[idx];

    if (rv.wreck > 0) {
      rv.wreck = Math.max(0, rv.wreck - DT);
      rv.aggro = false;
      rv.braking = true;
      rv.v = Math.max(8, rv.v - 28 * DT);
      rv.d += rv.v * DT;
      rv.x = Math.max(-bounds.rivalClamp, Math.min(bounds.rivalClamp, rv.x + rv.vx * DT));
      rv.vx *= 1 - 2 * DT;
      rv.heading = rv.wreck * Math.PI * 2; // two full spins, ending straight
      rv.targetX = rv.x;
      if (!rv.done && rv.d >= ctx.mode.totalDistance) rv.done = t;
      continue;
    }

    // Check traffic & other rivals ahead for lane dodging and braking
    const isBlocked = (laneX: number, lookAhead: number) => {
      for (const c of ctx.oncoming) {
        const gap = oncomingDistance(c, t) - rv.d;
        const cx = oncomingX(c, ctx.roadWidth);
        const ahead = c.v < 0 ? lookAhead * 1.45 : lookAhead;
        if (gap > -4 && gap < ahead && Math.abs(cx - laneX) < 2.2) return true;
      }
      for (let j = 0; j < s.rivals.length; j++) {
        if (j === idx) continue;
        const other = s.rivals[j];
        const gap = other.d - rv.d;
        if (gap > -3 && gap < 16 && Math.abs(other.x - laneX) < 2.0) return true;
      }
      return false;
    };

    const preferredX = def.x + 0.55 * Math.sin(Math.max(0, t - GO_TIME) * def.f);
    let desiredX = preferredX;
    // Personality: where this driver wants to be, and any extra pace
    const lead = rv.d - s.d; // > 0 means the rival is ahead of the player
    const calm = i - rv.hitAt < 320; // back off for a while after contact
    let surge = 0;
    rv.aggro = false;
    if (!s.done && !rv.done && !calm) {
      if (def.style === 'blocker' && lead > 5 && lead < 30) {
        desiredX = s.x;
        rv.aggro = true;
      } else if (def.style === 'rammer' && Math.abs(lead) < 5) {
        desiredX = s.x;
        rv.aggro = true;
      } else if (def.style === 'drafter' && lead < -4 && lead > -35) {
        desiredX = lead > -12 ? s.x + (s.x > 0 ? -3 : 3) : s.x;
        surge = lead > -12 ? 7 : 2;
        rv.aggro = lead > -12;
      }
    }
    if (def.style === 'daredevil' && Math.sin(t * 0.7) > 0.55) {
      surge = 9;
      rv.aggro = true;
    }
    if (def.style === 'pro') surge = 1;
    const reckless = def.style === 'daredevil' && rv.aggro;
    let boxedIn = false;

    if (isBlocked(rv.x, reckless ? 18 : 42)) {
      const open = candidates.find((cx) => !isBlocked(cx, 38));
      if (open !== undefined) {
        desiredX = open;
      } else {
        boxedIn = true;
      }
    }

    rv.targetX += (desiredX - rv.targetX) * 5.0 * DT;
    const latForce = (rv.targetX - rv.x) * 8.5 - rv.vx * 3.8;
    rv.vx += latForce * DT;
    rv.x = Math.max(-bounds.rivalClamp, Math.min(bounds.rivalClamp, rv.x + rv.vx * DT));
    rv.heading += (Math.max(-0.26, Math.min(0.26, rv.vx * 0.04)) - rv.heading) * 9 * DT;

    // Gentle rubber-banding keeps Sprint & 2 Laps exciting right to the line
    const gapToPlayer = s.d - rv.d; // > 0 means rival is behind player
    const rubberBand = rv.done ? 0 : Math.max(-4.5, Math.min(6.5, gapToPlayer * 0.065));
    const targetSpeed = (boxedIn ? 18 : def.v * ctx.pace + surge) + rubberBand;
    const curvBrake = Math.abs(ctx.curvature(rv.d + 18)) * rv.v * rv.v > 12;
    rv.braking = boxedIn || curvBrake || rv.v > targetSpeed + 4.0;

    const accel = rv.braking ? -16 : (targetSpeed - rv.v) * 0.85;
    rv.v = Math.max(8, Math.min(72, rv.v + accel * DT));
    rv.d += rv.v * DT;

    // Real rival-vs-traffic collision physics + spark bursts!
    for (const c of ctx.oncoming) {
      const rel = oncomingDistance(c, t) - rv.d;
      const cx = oncomingX(c, ctx.roadWidth);
      const dx = cx - rv.x;
      if (i - rv.hitAt > 90 && Math.abs(dx) < 1.95 && Math.abs(rel) < 4.3) {
        rv.hitAt = i;
        rv.v *= c.v < 0 ? 0.42 : 0.68;
        rv.vx = dx > 0 ? -5.5 : 5.5;
        rv.braking = true;
        if (i - rv.shovedAt < 200) takedown(s, rv, def.name, ctx);
        s.impacts.push({ x: (rv.x + cx) * 0.5, d: rv.d + rel * 0.5, intensity: c.v < 0 ? 1.0 : 0.65 });
      }
    }

    if (!rv.done && rv.d >= ctx.mode.totalDistance) {
      rv.done = t;
    }
  }
}

function takedown(s: SimState, rv: RivalState, name: string, ctx: SimulationContext): void {
  rv.wreck = 2;
  rv.shovedAt = -999;
  s.takedowns++;
  s.nitro = Math.min(100, s.nitro + 40 * ctx.carSpec.nitroChargeMult);
  s.combo = Math.min(8, s.combo + 1);
  s.comboTimer = 4.5;
  const pts = 500 * s.combo;
  s.score += pts;
  s.hitStopTimer = 0.18;
  triggerEvent(s, `TAKEDOWN ${name.toUpperCase()}! +${pts}`, 'hit', 1.6);
}

function triggerEvent(
  s: SimState,
  text: string,
  sound: SimState['eventSound'],
  duration = 1.5
): void {
  s.eventText = text;
  s.eventTimer = duration;
  s.eventSound = sound;
}

export function stepSimulation(s: SimState, i: number, ctx: SimulationContext): void {
  if (s.hitStopTimer > 0) s.hitStopTimer = Math.max(0, s.hitStopTimer - DT);
  if (s.eventTimer > 0) s.eventTimer = Math.max(0, s.eventTimer - DT);
  if (s.comboTimer > 0) {
    s.comboTimer = Math.max(0, s.comboTimer - DT);
    if (s.comboTimer <= 0) s.combo = 1;
  }
  if (s.padBoostTimer > 0) s.padBoostTimer = Math.max(0, s.padBoostTimer - DT);
  if (s.driftTurboTimer > 0) s.driftTurboTimer = Math.max(0, s.driftTurboTimer - DT);

  const t = i * DT;
  stepRivals(s, i, t, ctx);

  if (ctx.rec[i] === undefined) {
    const a = autoDrive(s, t, ctx);
    ctx.rec[i] = ctx.driven
      ? 0
      : (a.brake ? 8 : 4) | (s.x > a.x + 0.3 ? 1 : 0) | (s.x < a.x - 0.3 ? 2 : 0) | (a.boost ? 16 : 0);
  }
  const k = t < GO_TIME || s.done ? 0 : ctx.rec[i];

  if (t < GO_TIME && i > 0) {
    const prevSec = Math.ceil(GO_TIME - (i - 1) * DT);
    const curSec = Math.ceil(GO_TIME - t);
    if (curSec < prevSec && curSec >= 1) s.eventSound = 'countdown';
  }
  if (i === Math.round(GO_TIME / DT)) {
    triggerEvent(s, 'GO!', 'go', 1.1);
  }

  // Slipstream / Drafting check behind any live rival car
  let inDraft = false;
  if (t >= GO_TIME && !s.done && s.v > 22) {
    for (const rv of s.rivals) {
      const gap = rv.d - s.d;
      const dx = Math.abs(rv.x - s.x);
      if (gap > 5 && gap < 30 && dx < 1.9) {
        inDraft = true;
        break;
      }
    }
  }
  s.drafting = Math.max(0, Math.min(1, s.drafting + (inDraft ? 0.9 : -1.6) * DT));
  if (inDraft) {
    s.nitro = Math.min(100, s.nitro + 8 * ctx.carSpec.nitroChargeMult * DT);
    s.score += 14 * s.combo * DT;
  }

  // Nitro & boosts (Pad boost, Drift Exit Mini-Turbo, Manual Nitro)
  const wantNitro = Boolean(k & 16) && s.nitro > 1 && t >= GO_TIME && !s.done;
  const wasBoosting = s.boosting;
  s.boosting = wantNitro || s.padBoostTimer > 0 || s.driftTurboTimer > 0;
  if (wantNitro) {
    s.nitro = Math.max(0, s.nitro - 28 * DT);
  }
  if (s.boosting && !wasBoosting) {
    s.eventSound = 'boost';
  }

  // Brake-tap drift: tap brake while steering to start; centre or counter-steer to finish
  const stickQ = k >> 5;
  const steerIn = stickQ ? (stickQ - 16) / 10 : (k & 2 ? 1 : 0) - (k & 1 ? 1 : 0);
  const brakeDown = Boolean(k & 8);
  if (ctx.driven && brakeDown && !s.brakeHeld && !s.drift && Math.abs(steerIn) > 0.3 && s.v > 22) {
    s.drift = Math.sign(steerIn);
    s.driftTime = 0;
    s.neutralTime = 0;
  }
  s.brakeHeld = brakeDown;
  if (s.drift) {
    s.driftTime += DT;
    s.neutralTime = steerIn * s.drift < 0.15 ? s.neutralTime + DT : 0;
    const braking = brakeDown && s.driftTime > 0.35; // holding the brake means "slow down"
    if (braking || s.neutralTime > 0.15 || s.v < 20 || s.driftTime > 2.5) {
      s.drift = 0;
      // point the car the way it is moving, so it does not snap sideways on exit
      s.heading = Math.asin(Math.max(-0.3, Math.min(0.3, s.vx / Math.max(10, s.v))));
      s.yawRate = 0;
    }
  }

  const boostAccel = s.padBoostTimer > 0 ? 18 : s.driftTurboTimer > 0 ? 14 : wantNitro ? 13 : 0;
  const draftAccel = s.drafting * 4.8;
  const dragCoeff = (s.boosting ? 0.0022 : 0.0034) * ctx.carSpec.topDragMult;
  const baseAccel = 12.2 * ctx.carSpec.accelMult;
  const acc =
    (k & 4 ? baseAccel : 0) +
    boostAccel +
    draftAccel -
    (k & 8 ? (s.drift ? 6 : 26) : 0) -
    (t < GO_TIME ? 0 : 1.4) -
    s.v * s.v * dragCoeff;
  s.v = Math.max(0, s.v + acc * DT);
  if (s.v > s.maxSpeed) s.maxSpeed = s.v;

  // --- REALISTIC STEERING: Progressive Rack + Bicycle Model + Weight Transfer ---
  // Quantized joystick (bits 5+) or keyboard A/D/Left/Right
  const q = k >> 5;
  const rawSteer = q ? (q - 16) / 10 : (k & 2 ? 1 : 0) - (k & 1 ? 1 : 0);

  // Asymmetric steering rack: smooth controlled turn-in, faster self-aligning return at speed
  const speedRatio = Math.min(1, s.v / 55);
  const returning = Math.abs(rawSteer) < Math.abs(s.steer) || Math.sign(rawSteer) !== Math.sign(s.steer);
  const rackRate = returning ? 11.5 + speedRatio * 5.0 : 5.8 - speedRatio * 1.4;
  s.steer += (rawSteer - s.steer) * Math.min(1, rackRate * DT);

  // Speed-sensitive max steering angle (rad): nimble at low speed, rock-steady at 120+ mph
  const speedCurve = Math.pow(speedRatio, 0.72);
  const maxSteerAngle = 0.46 + (0.16 - 0.46) * speedCurve;
  // Subtle counter-steer assist when tail steps out so keyboard/touch slides are catchable & fun
  const counterAssist = -s.heading * 0.22 * (Math.abs(rawSteer) < 0.05 ? 1.0 : 0.35);
  const delta = Math.max(-0.5, Math.min(0.5, s.steer * maxSteerAngle + counterAssist));

  // Road surface & longitudinal weight transfer
  const bounds = getRoadBounds(ctx.roadWidth);
  const onShoulder = Math.abs(s.x) > bounds.shoulderX;
  const roadGrip = (ctx.modeAt(s.d) === 'clear' ? 1.0 : 0.84) * (onShoulder ? 0.78 : 1.0);
  const totalGrip = 15.8 * ctx.carSpec.gripMult * roadGrip;

  // Braking shifts weight forward (sharper turn-in, livelier rear); accel shifts rear (planted tail)
  const weightShift = Math.max(-0.22, Math.min(0.22, -acc * 0.011));
  const frontLoad = 0.50 + weightShift;
  const rearLoad = 0.50 - weightShift;
  const brakingNow = Boolean(k & 8) && s.v > 12;

  // Tire peak lateral force per axle
  const fGrip = totalGrip * frontLoad * 2.0;
  const rGrip = totalGrip * rearLoad * 2.0 * (brakingNow && Math.abs(s.steer) > 0.25 ? 0.74 : 1.0);

  // Vehicle wheelbase geometry (m)
  const lf = 1.32;
  const lr = 1.38;
  const vxSafe = Math.max(4.5, s.v);

  // Lateral velocity in car body frame (positive = right)
  const bodyVy = s.vx - s.v * Math.sin(s.heading);

  // Front and rear tire slip angles (rad)
  const alphaF = Math.atan2(bodyVy + s.yawRate * lf, vxSafe) - delta;
  const alphaR = Math.atan2(bodyVy - s.yawRate * lr, vxSafe);

  // Smooth Pacejka-inspired saturation curve: crisp linear grip, progressive breakaway
  const tireCurve = (alpha: number, stiffness: number, peak: number) =>
    -peak * Math.tanh(stiffness * alpha);

  const FyF = tireCurve(alphaF, 6.2, fGrip);
  const FyR = tireCurve(alphaR, 6.8, rGrip);

  // Centrifugal force from road curvature (with slight natural banking support)
  const roadCurv = ctx.curvature(s.d);
  const bendAccel = roadCurv * s.v * s.v * 0.88;

  // Only generate lateral/yaw motion once the car is rolling
  const rollFactor = Math.min(1, s.v / 5.0);
  const yawInertia = 1.18;
  const yawDamp = 3.2 + speedRatio * 1.4;
  // Gentle road-tangent self-alignment keeps straight-line driving composed on keyboard
  const alignTorque = -s.heading * (2.6 + speedRatio * 2.8);

  const yawAccel = ((FyF * lf * Math.cos(delta) - FyR * lr) / yawInertia - s.yawRate * yawDamp + alignTorque) * rollFactor;
  s.yawRate += yawAccel * DT;
  s.heading += s.yawRate * DT;
  // Clamp extreme heading so the car stays recoverable down the highway
  s.heading = Math.max(-0.62, Math.min(0.62, s.heading));

  // Total lateral acceleration in road frame
  const latTireAccel = (FyF * Math.cos(delta) + FyR) * rollFactor;
  // Couple heading direction into road lateral velocity
  const headingForce = (s.v * Math.sin(s.heading) - s.vx) * 2.4;
  const vxBefore = s.vx;
  s.vx += (latTireAccel + headingForce - bendAccel) * DT;
  // Gentle low-speed lateral damping so car doesn't creep when nearly stopped
  if (s.v < 3.0) s.vx *= Math.max(0, 1 - 6.0 * DT);
  if (s.drift) {
    // Scripted slide: the car hangs its tail out while the stick sets how far it moves across
    const push = Math.max(0, steerIn * s.drift);
    s.vx = vxBefore + (s.drift * (0.8 + 2.2 * push) - vxBefore) * Math.min(1, 9 * DT);
    s.heading += (s.drift * 0.3 - s.heading) * Math.min(1, 10 * DT);
    s.yawRate = 0;
    // never carry the slide into the guardrail
    if (Math.abs(s.x) > bounds.wallX - 1.4 && s.vx * s.x > 0) s.vx = 0;
  }
  s.x += s.vx * DT;

  // Slip magnitude for skid marks, drift smoke, and drift-turbo charging
  const slipRatio = Math.abs(alphaR) * 3.1 + (brakingNow && Math.abs(s.heading) > 0.08 ? 0.35 : 0);
  const targetSlide = slipRatio > 0.25 && s.v > 14 ? Math.sign(s.heading || s.vx || s.steer) * Math.min(1.6, slipRatio) : 0;
  s.slide += ((s.drift || targetSlide) - s.slide) * 7 * DT;

  // Tire scrub drag during hard cornering / shoulder gravel
  const cornerDrag = Math.abs(s.slide) * 1.7 + (onShoulder ? 2.4 : 0);
  s.v = Math.max(0, s.v - cornerDrag * DT);

  // Drift Exit Mini-Turbo & Nitro charging
  const isSliding = Math.abs(s.slide) > 0.42 && s.v > 19 && !s.done;
  if (isSliding) {
    s.nitro = Math.min(100, s.nitro + 14 * ctx.carSpec.nitroChargeMult * DT);
    s.driftCharge = Math.min(1, s.driftCharge + 0.68 * DT);
    s.score += 22 * s.combo * DT;
  } else {
    if (s.wasDrifting && s.driftCharge > 0.6 && !s.done) {
      s.driftTurboTimer = 0.85;
      s.score += 120 * s.combo;
      triggerEvent(s, `DRIFT TURBO! +${120 * s.combo}`, 'driftTurbo', 1.1);
    }
    s.driftCharge = Math.max(0, s.driftCharge - 2.2 * DT);
  }
  s.wasDrifting = isSliding;

  // Soft guardrail scrape & glancing rebound (emits sparks!)
  if (Math.abs(s.x) > bounds.wallX) {
    const sign = Math.sign(s.x);
    if (s.v > 14 && i % 10 === 0) {
      s.impacts.push({ x: sign * (bounds.wallX + 0.65), d: s.d, intensity: 0.45 });
      if (s.eventSound === 'none') s.eventSound = 'guardrail';
    }
    s.x = sign * bounds.wallX;
    if (sign * s.vx > 0) s.vx = -s.vx * 0.28;
    s.heading *= 0.82;
    s.yawRate *= 0.6;
    s.v *= 1 - 0.35 * DT;
  }

  // Forward advance projects along car heading
  s.d += s.v * Math.cos(s.heading) * DT;

  // Smooth chase camera lateral tracking & suspension pitch/roll driven by real G-force
  const targetRoll = Math.max(-0.085, Math.min(0.085, latTireAccel * 0.0042));
  const targetPitch = Math.max(-0.042, Math.min(0.045, acc * 0.0018));
  s.roll += (targetRoll - s.roll) * 8.5 * DT;
  s.pitch += (targetPitch - s.pitch) * 7.5 * DT;

  s.cx += (s.x - s.cx) * 4.2 * DT;
  s.a += ((s.v > 0.1 ? acc : 0) - s.a) * 6 * DT;
  s.lag += (s.v * 0.012 + Math.max(-4, s.a) * 0.14 - s.lag) * 3.5 * DT;

  if (s.done) return;

  if (t >= GO_TIME && s.v > 15) {
    s.score += s.v * 0.45 * DT;
  }

  // Boost pad detection
  for (let pIdx = 0; pIdx < ctx.boostPads.length; pIdx++) {
    const pad = ctx.boostPads[pIdx];
    if (
      pIdx !== s.lastPadIdx &&
      Math.abs(s.d - pad.d) < pad.length * 0.55 &&
      Math.abs(s.x - pad.x) < pad.width * 0.65
    ) {
      s.lastPadIdx = pIdx;
      s.padBoostTimer = 1.25;
      s.nitro = Math.min(100, s.nitro + 24 * ctx.carSpec.nitroChargeMult);
      s.combo = Math.min(8, s.combo + 1);
      s.comboTimer = 4.2;
      const pts = 150 * s.combo;
      s.score += pts;
      triggerEvent(s, `BOOST PAD! +${pts}`, 'pad', 1.2);
    }
  }

  // Live Rival collisions & Near-Misses
  for (const [idx, rv] of s.rivals.entries()) {
    if (rv.wreck > 0) continue;
    const rel = rv.d - s.d;
    const dx = rv.x - s.x;
    if (i - s.hitAt > 110 && Math.abs(dx) < 1.95 && Math.abs(rel) < 4.3) {
      s.hitAt = i;
      rv.hitAt = i;
      rv.shovedAt = i;
      const push = dx > 0 ? -5.2 : 5.2;
      s.impacts.push({ x: (s.x + rv.x) * 0.5, d: s.d + rel * 0.5, intensity: 0.95 });
      if (s.boosting && s.v >= rv.v) {
        // Nitro ram: the rival spins out and the player keeps their speed
        s.v *= 0.95;
        rv.vx = -push * 1.3;
        takedown(s, rv, RIVAL_DEFS[idx].name, ctx);
      } else {
        s.v *= rel > 0 ? 0.64 : 0.92;
        rv.v *= rel > 0 ? 1.06 : 0.72;
        s.vx = push;
        rv.vx = -push * 0.85;
        s.combo = 1;
        s.comboTimer = 0;
        s.hitStopTimer = 0.045;
        triggerEvent(s, 'CONTACT!', 'hit', 0.9);
      }
    } else if (
      s.v > 24 &&
      i - s.lastNearMissAt > 90 &&
      Math.abs(rel) < 2.2 &&
      Math.abs(dx) >= 1.95 &&
      Math.abs(dx) < 3.4
    ) {
      s.lastNearMissAt = i;
      s.nearMisses++;
      s.nitro = Math.min(100, s.nitro + 18 * ctx.carSpec.nitroChargeMult);
      s.combo = Math.min(8, s.combo + 1);
      s.comboTimer = 4.5;
      const pts = 100 * s.combo;
      s.score += pts;
      triggerEvent(s, `NEAR MISS x${s.combo}! +${pts}`, 'nearmiss', 1.3);
    }
  }

  // Traffic collisions & Near-Misses
  for (const c of ctx.oncoming) {
    const rel = oncomingDistance(c, t) - s.d;
    const cx = oncomingX(c, ctx.roadWidth);
    const dx = cx - s.x;
    if (i - s.hitAt > 120 && Math.abs(dx) < 1.95 && Math.abs(rel) < 4.3) {
      s.hitAt = i;
      s.v *= c.v < 0 ? 0.36 : 0.62;
      s.vx = s.x < cx ? -5.8 : 5.8;
      s.combo = 1;
      s.comboTimer = 0;
      s.hitStopTimer = c.v < 0 ? 0.075 : 0.05;
      s.impacts.push({ x: (s.x + cx) * 0.5, d: s.d + rel * 0.5, intensity: c.v < 0 ? 1.3 : 0.95 });
      triggerEvent(s, 'CRASH!', 'hit', 1.0);
    } else if (
      s.v > 24 &&
      i - s.lastNearMissAt > 90 &&
      Math.abs(rel) < 2.4 &&
      Math.abs(dx) >= 1.95 &&
      Math.abs(dx) < 3.6
    ) {
      s.lastNearMissAt = i;
      s.nearMisses++;
      s.nitro = Math.min(100, s.nitro + 22 * ctx.carSpec.nitroChargeMult);
      s.combo = Math.min(8, s.combo + 1);
      s.comboTimer = 4.5;
      const pts = 150 * s.combo;
      s.score += pts;
      triggerEvent(s, `CLOSE CALL x${s.combo}! +${pts}`, 'nearmiss', 1.3);
    }
  }

  // Sprint (100%) checkpoints
  if (ctx.mode.id === 'sprint') {
    const nextCp = Math.floor((s.d / ctx.mode.totalDistance) * 4);
    if (nextCp > s.checkpoint && nextCp < 4) {
      s.checkpoint = nextCp;
      s.nitro = Math.min(100, s.nitro + 16);
      triggerEvent(s, `${nextCp * 25}% CHECKPOINT!`, 'checkpoint', 1.5);
    }
  } else {
    const currentLap = Math.min(ctx.mode.totalLaps, Math.floor(s.d / ctx.mode.lapLength) + 1);
    if (currentLap > s.lap) {
      const lapTime = t - s.lapStartTime;
      if (!s.bestLap || lapTime < s.bestLap) s.bestLap = lapTime;
      s.lap = currentLap;
      s.lapStartTime = t;
      s.nitro = Math.min(100, s.nitro + 30);
      triggerEvent(
        s,
        currentLap === ctx.mode.totalLaps ? `FINAL LAP! (${lapTime.toFixed(1)}s)` : `LAP ${currentLap}/${ctx.mode.totalLaps}!`,
        'lap',
        2.0
      );
    }
  }

  if (s.d >= ctx.mode.totalDistance) {
    const finalLap = t - s.lapStartTime;
    if (ctx.mode.id === 'laps' && (!s.bestLap || finalLap < s.bestLap)) {
      s.bestLap = finalLap;
    }
    s.done = t;
    s.place = 1 + s.rivals.filter((rv) => rv.d >= ctx.mode.totalDistance).length;
    triggerEvent(s, `FINISH P${s.place}!`, 'finish', 3.0);
  }
}
