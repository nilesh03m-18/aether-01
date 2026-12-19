/**
 * Pure TypeScript ferrofluid math mirror (zero Three.js imports).
 *
 * This module matches the exact TSL node graph in `src/scene/ferroField.ts`
 * so unit tests and Phase 3's CPU `.glb` baker produce faithful geometry.
 */

export type Vec3Tuple = [number, number, number];

export const FERRO_FIELD_CONFIG = {
  baseRadius: 0.72,
  cellFreq: 2.95,
  cellJitter: 0.34,
  smoothK: 0.24,
  proxDivisor: 0.92,
  spikeHeight: 0.56,
  ridgeAmp: 0.036,
  dipoleBoost: 0.42,
  counterPoleBoost: 0.14,
  dipoleLean: 0.14,
  dipoleInertia: 0.06,
  orbitRate: 0.62,
  finiteDiffEps: 0.008,
  /** Inner containment ring inner radius is 1.68 — spikes stay safely inside. */
  maxSafeRadius: 1.62,
} as const;

export interface FerroFieldParams {
  time: number;
  dipoleDir: Vec3Tuple;
  dipoleVel: Vec3Tuple;
  dipoleStrength: number;
  bass: number;
  mid: number;
  treble: number;
  pulse: number;
}

export interface FerroDisplacementSample {
  position: Vec3Tuple;
  radius: number;
  spikeHeight: number;
  valleyFactor: number;
  dipoleAlign: number;
}

export interface DipoleSpringState {
  dir: Vec3Tuple;
  vel: Vec3Tuple;
  strength: number;
  strengthVel: number;
  dipoleTesla: number;
}

const TAU = Math.PI * 2;

function clamp(x: number, min: number, max: number): number {
  if (x < min) return min;
  if (x > max) return max;
  return x;
}

function fract(x: number): number {
  return x - Math.floor(x);
}

function length3(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

/**
 * Deterministic trig-free hash33 (Dave Hoskins constants) for GPU/CPU parity.
 */
export function hash33(ix: number, iy: number, iz: number): Vec3Tuple {
  let px = fract(ix * 0.1031);
  let py = fract(iy * 0.1030);
  let pz = fract(iz * 0.0973);
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += d;
  py += d;
  pz += d;
  return [
    fract((px + py) * pz),
    fract((px + pz) * py),
    fract((py + pz) * px),
  ];
}

/**
 * Polynomial smooth minimum for C2-smooth specular valleys between spikes.
 */
export function smoothMin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}

function normalize3(x: number, y: number, z: number): Vec3Tuple {
  const len = length3(x, y, z);
  if (len < 1e-8) return [0, 1, 0];
  const inv = 1 / len;
  return [x * inv, y * inv, z * inv];
}

/**
 * Evaluates displaced vertex position and surface attributes at a unit direction.
 */
export function evaluateFerroDisplacement(
  rawDir: Vec3Tuple,
  params: FerroFieldParams,
): FerroDisplacementSample {
  const C = FERRO_FIELD_CONFIG;
  const [nx, ny, nz] = normalize3(rawDir[0], rawDir[1], rawDir[2]);
  const [dx, dy, dz] = normalize3(
    params.dipoleDir[0],
    params.dipoleDir[1],
    params.dipoleDir[2],
  );

  const qx = nx * C.cellFreq;
  const qy = ny * C.cellFreq;
  const qz = nz * C.cellFreq;

  const baseIx = Math.floor(qx);
  const baseIy = Math.floor(qy);
  const baseIz = Math.floor(qz);

  const t = params.time * C.orbitRate;
  let dMin = 4.0;

  for (let oz = -1; oz <= 1; oz++) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = baseIx + ox;
        const cy = baseIy + oy;
        const cz = baseIz + oz;
        const [hx, hy, hz] = hash33(cx, cy, cz);

        const fx = cx + 0.5 + C.cellJitter * Math.sin(hx * TAU + t);
        const fy = cy + 0.5 + C.cellJitter * Math.sin(hy * TAU + t * 1.13);
        const fz = cz + 0.5 + C.cellJitter * Math.sin(hz * TAU + t * 0.91);

        const dist = length3(qx - fx, qy - fy, qz - fz);
        dMin = smoothMin(dMin, dist, C.smoothK);
      }
    }
  }

  // Concave Rosensweig needle profile — crisp valleys and razor spike crests
  const prox = clamp(1 - dMin / C.proxDivisor, 0, 1);
  const baseSpike = 0.52 * Math.pow(prox, 2.8) + 0.48 * Math.pow(prox, 6.2);

  // Subtle harmonic ridge modulation (audio-reactive mid/treble hooks)
  const ridgeFreq = 9.0;
  const ridgeWave =
    Math.sin(nx * ridgeFreq + params.time * 1.1) *
    Math.cos(ny * ridgeFreq - params.time * 0.85) *
    Math.sin(nz * ridgeFreq + params.time * 0.7);
  const ridgeFactor = 1 + params.mid * 0.95 + params.treble * 1.15;
  const ridge = Math.pow(Math.abs(ridgeWave), 1.5) * C.ridgeAmp * ridgeFactor;

  // Magnetic dipole eruption + secondary counter-pole pull
  const dotDipole = nx * dx + ny * dy + nz * dz;
  const align = Math.max(dotDipole, 0);
  const counter = Math.max(-dotDipole, 0);
  const dipoleFactor =
    1 +
    params.dipoleStrength *
      (C.dipoleBoost * Math.pow(align, 1.6) +
        C.counterPoleBoost * Math.pow(counter, 2.0));

  // Audio-reactive radial spike boost & core volumetric breathing
  const audioSpikeBoost = 1 + params.bass * 0.42 + params.pulse * 0.32;
  const coreRadius =
    C.baseRadius +
    params.bass * 0.085 +
    params.pulse * 0.055 +
    0.012 * Math.sin(params.time * 1.4);

  // Soft ceiling ensures spikes never clip the inner containment ring
  const displacedRadius = Math.min(
    coreRadius +
      (baseSpike * C.spikeHeight * audioSpikeBoost + ridge * (0.35 + baseSpike)) *
        dipoleFactor,
    C.maxSafeRadius,
  );

  // Tangential tip lean toward dipoleDir + subtle inertial drag from dipoleVel
  const leanWeight = baseSpike * params.dipoleStrength;
  const txRaw = dx - nx * dotDipole;
  const tyRaw = dy - ny * dotDipole;
  const tzRaw = dz - nz * dotDipole;

  const vDotN =
    params.dipoleVel[0] * nx + params.dipoleVel[1] * ny + params.dipoleVel[2] * nz;
  const vxTan = params.dipoleVel[0] - nx * vDotN;
  const vyTan = params.dipoleVel[1] - ny * vDotN;
  const vzTan = params.dipoleVel[2] - nz * vDotN;

  const px =
    nx * displacedRadius +
    txRaw * (C.dipoleLean * leanWeight) -
    vxTan * (C.dipoleInertia * baseSpike);
  const py =
    ny * displacedRadius +
    tyRaw * (C.dipoleLean * leanWeight) -
    vyTan * (C.dipoleInertia * baseSpike);
  const pz =
    nz * displacedRadius +
    tzRaw * (C.dipoleLean * leanWeight) -
    vzTan * (C.dipoleInertia * baseSpike);

  const finalRadius = length3(px, py, pz);
  const clampedScale =
    finalRadius > C.maxSafeRadius ? C.maxSafeRadius / finalRadius : 1;

  return {
    position: [px * clampedScale, py * clampedScale, pz * clampedScale],
    radius: finalRadius * clampedScale,
    spikeHeight: clamp(baseSpike * audioSpikeBoost * dipoleFactor, 0, 1.5),
    valleyFactor: clamp(1 - prox, 0, 1),
    dipoleAlign: align,
  };
}

/**
 * Singularity-free right-handed orthonormal basis around a unit normal.
 */
export function buildTangentBasis(unitDir: Vec3Tuple): {
  t1: Vec3Tuple;
  t2: Vec3Tuple;
} {
  const [nx, ny, nz] = unitDir;
  // Choose reference up vector away from the poles
  const ux = Math.abs(ny) < 0.99 ? 0 : 1;
  const uy = Math.abs(ny) < 0.99 ? 1 : 0;
  const uz = 0;

  // t1 = normalize(cross(up, n))
  const c1x = uy * nz - uz * ny;
  const c1y = uz * nx - ux * nz;
  const c1z = ux * ny - uy * nx;
  const t1 = normalize3(c1x, c1y, c1z);

  // t2 = cross(n, t1) — already unit length and ensures cross(t1, t2) = n
  const t2: Vec3Tuple = [
    ny * t1[2] - nz * t1[1],
    nz * t1[0] - nx * t1[2],
    nx * t1[1] - ny * t1[0],
  ];

  return { t1, t2 };
}

/**
 * Finite-difference surface normal matching the TSL vertex normal graph.
 */
export function evaluateFerroNormal(
  rawDir: Vec3Tuple,
  params: FerroFieldParams,
  eps: number = FERRO_FIELD_CONFIG.finiteDiffEps,
): Vec3Tuple {
  const n0 = normalize3(rawDir[0], rawDir[1], rawDir[2]);
  const { t1, t2 } = buildTangentBasis(n0);

  const d1 = normalize3(n0[0] + t1[0] * eps, n0[1] + t1[1] * eps, n0[2] + t1[2] * eps);
  const d2 = normalize3(n0[0] + t2[0] * eps, n0[1] + t2[1] * eps, n0[2] + t2[2] * eps);

  const p0 = evaluateFerroDisplacement(n0, params).position;
  const p1 = evaluateFerroDisplacement(d1, params).position;
  const p2 = evaluateFerroDisplacement(d2, params).position;

  const e1x = p1[0] - p0[0];
  const e1y = p1[1] - p0[1];
  const e1z = p1[2] - p0[2];

  const e2x = p2[0] - p0[0];
  const e2y = p2[1] - p0[1];
  const e2z = p2[2] - p0[2];

  const cx = e1y * e2z - e1z * e2y;
  const cy = e1z * e2x - e1x * e2z;
  const cz = e1x * e2y - e1y * e2x;

  return normalize3(cx, cy, cz);
}

export function createInitialDipoleState(): DipoleSpringState {
  return {
    dir: [0, 0.85, 0.52],
    vel: [0, 0, 0],
    strength: 0.42,
    strengthVel: 0,
    dipoleTesla: 0.42,
  };
}

/**
 * Critically damped 3D spring update for cursor-tracked magnetic dipole inertia.
 * Mutates `state` in place for zero-allocation execution inside the render loop.
 */
export function stepDipoleSpring(
  state: DipoleSpringState,
  targetDir: Vec3Tuple,
  targetStrength: number,
  rawDt: number,
): DipoleSpringState {
  const dt = clamp(rawDt, 0, 0.05);
  if (dt === 0) return state;

  const [tx, ty, tz] = normalize3(targetDir[0], targetDir[1], targetDir[2]);
  const stiffness = 42;
  const damping = 11.5;

  const ax = (tx - state.dir[0]) * stiffness - state.vel[0] * damping;
  const ay = (ty - state.dir[1]) * stiffness - state.vel[1] * damping;
  const az = (tz - state.dir[2]) * stiffness - state.vel[2] * damping;

  state.vel[0] += ax * dt;
  state.vel[1] += ay * dt;
  state.vel[2] += az * dt;

  // Clamp peak velocity to prevent spikes during rapid pointer sweeps
  const vLen = length3(state.vel[0], state.vel[1], state.vel[2]);
  const maxVel = 6.5;
  if (vLen > maxVel) {
    const s = maxVel / vLen;
    state.vel[0] *= s;
    state.vel[1] *= s;
    state.vel[2] *= s;
  }

  const nextX = state.dir[0] + state.vel[0] * dt;
  const nextY = state.dir[1] + state.vel[1] * dt;
  const nextZ = state.dir[2] + state.vel[2] * dt;
  const nLen = length3(nextX, nextY, nextZ);
  if (nLen > 1e-6) {
    const inv = 1 / nLen;
    state.dir[0] = nextX * inv;
    state.dir[1] = nextY * inv;
    state.dir[2] = nextZ * inv;
  }

  const clampedTargetStrength = clamp(targetStrength, 0, 1);
  const sAcc =
    (clampedTargetStrength - state.strength) * 28 - state.strengthVel * 9.5;
  state.strengthVel += sAcc * dt;
  state.strength = clamp(state.strength + state.strengthVel * dt, 0, 1);

  const velBoost = clamp(vLen / maxVel, 0, 1) * 0.24;
  state.dipoleTesla = 0.38 + state.strength * 0.86 + velBoost;

  return state;
}

/**
 * Captures a deterministic, deep-cloned `FerroFieldParams` snapshot combining
 * sculpture time, magnetic dipole state, and frozen audio FFT levels for
 * Phase 3 CPU `.glb` geometry baking.
 */
export function captureFrozenFieldParams(
  time: number,
  dipoleState: DipoleSpringState,
  audio: { bass: number; mid: number; treble: number; pulse: number },
): FerroFieldParams {
  return {
    time,
    dipoleDir: [dipoleState.dir[0], dipoleState.dir[1], dipoleState.dir[2]],
    dipoleVel: [dipoleState.vel[0], dipoleState.vel[1], dipoleState.vel[2]],
    dipoleStrength: dipoleState.strength,
    bass: audio.bass,
    mid: audio.mid,
    treble: audio.treble,
    pulse: audio.pulse,
  };
}
