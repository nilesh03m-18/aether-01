/**
 * Deterministic Sculpture Snapshot contract (zero Three.js imports).
 *
 * Shared between the live WebGPU engine, compact URL preset codec,
 * CPU `.glb` mesh baker, and 4K studio wallpaper compositor.
 */

import type { FerroFieldParams, Vec3Tuple } from "./ferroFieldMath";
import { MATERIAL_ORDER, type MaterialId } from "./materialPresets";

export interface SculptureAudioSnapshot {
  bass: number;
  mid: number;
  treble: number;
  pulse: number;
  audioEnergy: number;
  peakHz: number;
}

export interface RingAngles {
  /** Outer gimbal ring rotation in radians. */
  outer: number;
  /** Inner gimbal ring spin angle in radians. */
  inner: number;
}

export interface CameraPose {
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export interface SculptureSnapshot {
  material: MaterialId;
  frozen: boolean;
  time: number;
  dipoleDir: Vec3Tuple;
  dipoleStrength: number;
  dipoleVel: Vec3Tuple;
  audio: SculptureAudioSnapshot;
  ringAngles: RingAngles;
  cameraPose: CameraPose;
  reactivityGain: number;
}

export const DEFAULT_CAMERA_POS: Vec3Tuple = [0, 3.05, 4.45];
export const DEFAULT_CAMERA_TARGET: Vec3Tuple = [0, 0, 0];
export const CAMERA_MIN_DISTANCE = 3.6;
export const CAMERA_MAX_DISTANCE = 9.5;
export const MAX_DIPOLE_VEL = 6.5;

const MAX_TIME = 100000;
const MAX_PEAK_HZ = 20000;
const MAX_TARGET_COMPONENT = 1.5;
const MIN_REACTIVITY_GAIN = 0.5;
const MAX_REACTIVITY_GAIN = 2.0;
const DEFAULT_DIPOLE_STRENGTH = 0.42;
const DEFAULT_REACTIVITY_GAIN = 1.0;
const TAU = Math.PI * 2;
const RAW_DEFAULT_DIPOLE_DIR: Vec3Tuple = [0, 0.85, 0.52];

const VALID_MATERIALS = new Set<string>(MATERIAL_ORDER);

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clampedFinite(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return clamp(value, min, max);
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function wrapRadians(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  if (value >= -Math.PI && value <= Math.PI) return normalizeZero(value);
  const wrapped = (((value + Math.PI) % TAU) + TAU) % TAU - Math.PI;
  return normalizeZero(wrapped);
}

function normalizeVec3OrFallback(raw: unknown, fallback: Vec3Tuple): Vec3Tuple {
  if (Array.isArray(raw) && raw.length >= 3) {
    const x: unknown = raw[0];
    const y: unknown = raw[1];
    const z: unknown = raw[2];
    if (
      typeof x === "number" &&
      typeof y === "number" &&
      typeof z === "number" &&
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      Number.isFinite(z)
    ) {
      const len = Math.sqrt(x * x + y * y + z * z);
      if (len > 1e-6) {
        const inv = 1 / len;
        return [
          normalizeZero(x * inv),
          normalizeZero(y * inv),
          normalizeZero(z * inv),
        ];
      }
    }
  }

  const flen = Math.sqrt(
    fallback[0] * fallback[0] +
      fallback[1] * fallback[1] +
      fallback[2] * fallback[2],
  );
  if (flen > 1e-6) {
    const inv = 1 / flen;
    return [
      normalizeZero(fallback[0] * inv),
      normalizeZero(fallback[1] * inv),
      normalizeZero(fallback[2] * inv),
    ];
  }
  return [0, 1, 0];
}

function sanitizeDipoleVel(raw: unknown): Vec3Tuple {
  let vx = 0;
  let vy = 0;
  let vz = 0;

  if (Array.isArray(raw) && raw.length >= 3) {
    vx = finiteOr(raw[0], 0);
    vy = finiteOr(raw[1], 0);
    vz = finiteOr(raw[2], 0);
  }

  const len = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (len > MAX_DIPOLE_VEL) {
    const scale = MAX_DIPOLE_VEL / len;
    vx *= scale;
    vy *= scale;
    vz *= scale;
  }

  return [normalizeZero(vx), normalizeZero(vy), normalizeZero(vz)];
}

function isMaterialId(value: unknown): value is MaterialId {
  return typeof value === "string" && VALID_MATERIALS.has(value);
}

function sanitizeCameraPose(raw: Partial<CameraPose> | undefined): CameraPose {
  const rawTarget = raw?.target;
  const tx = Array.isArray(rawTarget)
    ? clampedFinite(
        rawTarget[0],
        -MAX_TARGET_COMPONENT,
        MAX_TARGET_COMPONENT,
        DEFAULT_CAMERA_TARGET[0],
      )
    : DEFAULT_CAMERA_TARGET[0];
  const ty = Array.isArray(rawTarget)
    ? clampedFinite(
        rawTarget[1],
        -MAX_TARGET_COMPONENT,
        MAX_TARGET_COMPONENT,
        DEFAULT_CAMERA_TARGET[1],
      )
    : DEFAULT_CAMERA_TARGET[1];
  const tz = Array.isArray(rawTarget)
    ? clampedFinite(
        rawTarget[2],
        -MAX_TARGET_COMPONENT,
        MAX_TARGET_COMPONENT,
        DEFAULT_CAMERA_TARGET[2],
      )
    : DEFAULT_CAMERA_TARGET[2];

  const target: Vec3Tuple = [
    normalizeZero(tx),
    normalizeZero(ty),
    normalizeZero(tz),
  ];

  const rawPos = raw?.position;
  let px = DEFAULT_CAMERA_POS[0];
  let py = DEFAULT_CAMERA_POS[1];
  let pz = DEFAULT_CAMERA_POS[2];

  if (Array.isArray(rawPos) && rawPos.length >= 3) {
    const rx: unknown = rawPos[0];
    const ry: unknown = rawPos[1];
    const rz: unknown = rawPos[2];
    if (
      typeof rx === "number" &&
      typeof ry === "number" &&
      typeof rz === "number" &&
      Number.isFinite(rx) &&
      Number.isFinite(ry) &&
      Number.isFinite(rz)
    ) {
      px = rx;
      py = ry;
      pz = rz;
    }
  }

  let dx = px - target[0];
  let dy = py - target[1];
  let dz = pz - target[2];
  let dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

  if (dist < 1e-4) {
    px = DEFAULT_CAMERA_POS[0];
    py = DEFAULT_CAMERA_POS[1];
    pz = DEFAULT_CAMERA_POS[2];
    dx = px - target[0];
    dy = py - target[1];
    dz = pz - target[2];
    dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  const clampedDist = clamp(dist, CAMERA_MIN_DISTANCE, CAMERA_MAX_DISTANCE);
  if (Math.abs(clampedDist - dist) > 1e-6 && dist > 1e-6) {
    const scale = clampedDist / dist;
    px = target[0] + dx * scale;
    py = target[1] + dy * scale;
    pz = target[2] + dz * scale;
  }

  return {
    position: [normalizeZero(px), normalizeZero(py), normalizeZero(pz)],
    target,
  };
}

/**
 * Matches the magnetic flux density formula in `ferroFieldMath.ts`.
 */
export function computeDipoleTesla(
  dipoleStrength: number,
  dipoleVel: Vec3Tuple,
): number {
  const strength = clampedFinite(dipoleStrength, 0, 1, 0);
  const vx = finiteOr(dipoleVel[0], 0);
  const vy = finiteOr(dipoleVel[1], 0);
  const vz = finiteOr(dipoleVel[2], 0);
  const vLen = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const velBoost = clamp(vLen / MAX_DIPOLE_VEL, 0, 1) * 0.24;
  return 0.38 + strength * 0.86 + velBoost;
}

export function createDefaultSculptureSnapshot(): SculptureSnapshot {
  return {
    material: "obsidian",
    frozen: false,
    time: 0,
    dipoleDir: normalizeVec3OrFallback(
      RAW_DEFAULT_DIPOLE_DIR,
      RAW_DEFAULT_DIPOLE_DIR,
    ),
    dipoleStrength: DEFAULT_DIPOLE_STRENGTH,
    dipoleVel: [0, 0, 0],
    audio: {
      bass: 0,
      mid: 0,
      treble: 0,
      pulse: 0,
      audioEnergy: 0,
      peakHz: 0,
    },
    ringAngles: {
      outer: 0,
      inner: 0,
    },
    cameraPose: {
      position: [
        DEFAULT_CAMERA_POS[0],
        DEFAULT_CAMERA_POS[1],
        DEFAULT_CAMERA_POS[2],
      ],
      target: [
        DEFAULT_CAMERA_TARGET[0],
        DEFAULT_CAMERA_TARGET[1],
        DEFAULT_CAMERA_TARGET[2],
      ],
    },
    reactivityGain: DEFAULT_REACTIVITY_GAIN,
  };
}

export function sanitizeSculptureSnapshot(
  raw: Partial<SculptureSnapshot>,
): SculptureSnapshot {
  const material: MaterialId = isMaterialId(raw.material)
    ? raw.material
    : "obsidian";
  const frozen = raw.frozen === true;
  const time = normalizeZero(clampedFinite(raw.time, 0, MAX_TIME, 0));
  const dipoleDir = normalizeVec3OrFallback(
    raw.dipoleDir,
    RAW_DEFAULT_DIPOLE_DIR,
  );
  const dipoleStrength = normalizeZero(
    clampedFinite(raw.dipoleStrength, 0, 1, DEFAULT_DIPOLE_STRENGTH),
  );
  const dipoleVel = sanitizeDipoleVel(raw.dipoleVel);

  const rawAudio: Partial<SculptureAudioSnapshot> | undefined = raw.audio;
  const audio: SculptureAudioSnapshot = {
    bass: normalizeZero(clampedFinite(rawAudio?.bass, 0, 1, 0)),
    mid: normalizeZero(clampedFinite(rawAudio?.mid, 0, 1, 0)),
    treble: normalizeZero(clampedFinite(rawAudio?.treble, 0, 1, 0)),
    pulse: normalizeZero(clampedFinite(rawAudio?.pulse, 0, 1, 0)),
    audioEnergy: normalizeZero(clampedFinite(rawAudio?.audioEnergy, 0, 1, 0)),
    peakHz: normalizeZero(clampedFinite(rawAudio?.peakHz, 0, MAX_PEAK_HZ, 0)),
  };

  const rawAngles: Partial<RingAngles> | undefined = raw.ringAngles;
  const ringAngles: RingAngles = {
    outer: wrapRadians(rawAngles?.outer),
    inner: wrapRadians(rawAngles?.inner),
  };

  const cameraPose = sanitizeCameraPose(raw.cameraPose);
  const reactivityGain = normalizeZero(
    clampedFinite(
      raw.reactivityGain,
      MIN_REACTIVITY_GAIN,
      MAX_REACTIVITY_GAIN,
      DEFAULT_REACTIVITY_GAIN,
    ),
  );

  return {
    material,
    frozen,
    time,
    dipoleDir,
    dipoleStrength,
    dipoleVel,
    audio,
    ringAngles,
    cameraPose,
    reactivityGain,
  };
}

export function snapshotToFerroFieldParams(
  snapshot: SculptureSnapshot,
): FerroFieldParams {
  return {
    time: snapshot.time,
    dipoleDir: [
      snapshot.dipoleDir[0],
      snapshot.dipoleDir[1],
      snapshot.dipoleDir[2],
    ],
    dipoleVel: [
      snapshot.dipoleVel[0],
      snapshot.dipoleVel[1],
      snapshot.dipoleVel[2],
    ],
    dipoleStrength: snapshot.dipoleStrength,
    bass: snapshot.audio.bass,
    mid: snapshot.audio.mid,
    treble: snapshot.audio.treble,
    pulse: snapshot.audio.pulse,
  };
}
