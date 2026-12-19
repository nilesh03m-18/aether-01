/**
 * Compact binary URL preset codec for AETHER // 01 (zero Three.js imports).
 *
 * Layout: 50-byte little-endian payload, Base64URL encoded (67 chars),
 * prefixed with `v1_` for a fixed 70-character share token.
 */

import { MATERIAL_ORDER, type MaterialId } from "@/scene/materialPresets";
import {
  MAX_DIPOLE_VEL,
  sanitizeSculptureSnapshot,
  type SculptureSnapshot,
} from "@/scene/sculptureSnapshot";

export const PRESET_QUERY_PARAM = "s";
export const PRESET_CODEC_VERSION = "v1";
export const PRESET_BINARY_BYTE_LENGTH = 50;

export type PresetDecodeResult =
  | { ok: true; snapshot: SculptureSnapshot }
  | { ok: false; error: string };

export interface GalleryPreset {
  id: string;
  title: string;
  shortLabel: string;
  snapshot: SculptureSnapshot;
}

const TOKEN_PREFIX = `${PRESET_CODEC_VERSION}_`;
const BASE64URL_PAYLOAD_LENGTH = 67;
const BASE64URL_PATTERN = /^[A-Za-z0-9\-_]+$/;

const MAX_PEAK_HZ = 20000;
const CAMERA_POS_RANGE = 12;
const CAMERA_TARGET_RANGE = 3;
const MIN_REACTIVITY_GAIN = 0.5;
const MAX_REACTIVITY_GAIN = 2.0;

const INT16_SCALE = 32767;
const UINT16_SCALE = 65535;
const RESERVED_FLAG_MASK = ~0x07;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function encodeInt16Symmetric(value: number, maxAbs: number): number {
  const clamped = clamp(value, -maxAbs, maxAbs);
  return Math.round((clamped / maxAbs) * INT16_SCALE);
}

function decodeInt16Symmetric(encoded: number, maxAbs: number): number {
  const normalized = clamp(encoded / INT16_SCALE, -1, 1);
  return normalized * maxAbs;
}

function encodeUint16Range(value: number, min: number, max: number): number {
  const t = clamp((value - min) / (max - min), 0, 1);
  return Math.round(t * UINT16_SCALE);
}

function decodeUint16Range(encoded: number, min: number, max: number): number {
  return min + (encoded / UINT16_SCALE) * (max - min);
}

function computeChecksum(bytes: Uint8Array): number {
  let sum = 0;
  let xor = 0;
  for (let i = 0; i < PRESET_BINARY_BYTE_LENGTH - 1; i++) {
    const byte = bytes[i] ?? 0;
    sum = (sum + byte) & 0xff;
    xor = (xor ^ byte) & 0xff;
  }
  return ((sum * 31) ^ xor ^ 0xa5) & 0xff;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (
    encoded.length !== BASE64URL_PAYLOAD_LENGTH ||
    !BASE64URL_PATTERN.test(encoded)
  ) {
    return null;
  }

  const standard = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (standard.length % 4)) % 4;
  if (padLength === 3) return null;

  let binary: string;
  try {
    binary = atob(standard + "=".repeat(padLength));
  } catch {
    return null;
  }

  if (binary.length !== PRESET_BINARY_BYTE_LENGTH) {
    return null;
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function normalizeUnitTuple(
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const len = Math.sqrt(x * x + y * y + z * z);
  const inv = 1 / len;
  return [x * inv, y * inv, z * inv];
}

export const GALLERY_PRESETS: readonly GalleryPreset[] = [
  {
    id: "obsidian-corona",
    title: "01 OBSIDIAN CORONA",
    shortLabel: "Corona",
    snapshot: {
      material: "obsidian",
      frozen: true,
      time: 14.2,
      dipoleDir: normalizeUnitTuple(0.18, 0.86, 0.48),
      dipoleStrength: 0.92,
      dipoleVel: [0.45, 0.12, -0.2],
      audio: {
        bass: 0.84,
        mid: 0.48,
        treble: 0.56,
        pulse: 0.72,
        audioEnergy: 0.68,
        peakHz: 92,
      },
      ringAngles: {
        outer: 0.42,
        inner: -0.68,
      },
      cameraPose: {
        position: [0, 3.05, 4.45],
        target: [0, 0, 0],
      },
      reactivityGain: 1.25,
    },
  },
  {
    id: "bismuth-bloom",
    title: "02 BISMUTH BLOOM",
    shortLabel: "Bismuth",
    snapshot: {
      material: "bismuth",
      frozen: true,
      time: 27.6,
      dipoleDir: normalizeUnitTuple(-0.56, 0.68, 0.47),
      dipoleStrength: 0.86,
      dipoleVel: [-1.15, 0.62, 0.34],
      audio: {
        bass: 0.52,
        mid: 0.88,
        treble: 0.79,
        pulse: 0.61,
        audioEnergy: 0.74,
        peakHz: 1420,
      },
      ringAngles: {
        outer: -0.94,
        inner: 1.22,
      },
      cameraPose: {
        position: [2.35, 2.75, 4.1],
        target: [0, 0, 0],
      },
      reactivityGain: 1.35,
    },
  },
  {
    id: "mercury-ripple",
    title: "03 MERCURY RIPPLE",
    shortLabel: "Mercury",
    snapshot: {
      material: "mercury",
      frozen: true,
      time: 41.8,
      dipoleDir: normalizeUnitTuple(0.64, 0.36, 0.68),
      dipoleStrength: 0.78,
      dipoleVel: [2.1, -0.45, 0.88],
      audio: {
        bass: 0.46,
        mid: 0.71,
        treble: 0.94,
        pulse: 0.58,
        audioEnergy: 0.7,
        peakHz: 6850,
      },
      ringAngles: {
        outer: 1.54,
        inner: -1.86,
      },
      cameraPose: {
        position: [-2.15, 2.25, 4.3],
        target: [0, 0, 0],
      },
      reactivityGain: 1.15,
    },
  },
  {
    id: "plasma-lens",
    title: "04 PLASMA LENS",
    shortLabel: "Plasma",
    snapshot: {
      material: "plasma",
      frozen: true,
      time: 58.4,
      dipoleDir: normalizeUnitTuple(0.08, 0.52, 0.85),
      dipoleStrength: 0.96,
      dipoleVel: [0.22, 0.95, -0.48],
      audio: {
        bass: 0.74,
        mid: 0.66,
        treble: 0.82,
        pulse: 0.89,
        audioEnergy: 0.81,
        peakHz: 320,
      },
      ringAngles: {
        outer: -0.28,
        inner: 0.91,
      },
      cameraPose: {
        position: [0.65, 2.95, 5.15],
        target: [0, 0, 0],
      },
      reactivityGain: 1.4,
    },
  },
];

export function encodeSculpturePreset(snapshot: SculptureSnapshot): string {
  const clean = sanitizeSculptureSnapshot(snapshot);
  const buffer = new ArrayBuffer(PRESET_BINARY_BYTE_LENGTH);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const rawMaterialIdx = MATERIAL_ORDER.indexOf(clean.material);
  const materialIdx = rawMaterialIdx >= 0 ? rawMaterialIdx : 0;
  const flags = (materialIdx & 0x03) | ((clean.frozen ? 1 : 0) << 2);

  view.setUint8(0, flags);
  view.setFloat32(1, clean.time, true);

  view.setInt16(5, encodeInt16Symmetric(clean.dipoleDir[0], 1), true);
  view.setInt16(7, encodeInt16Symmetric(clean.dipoleDir[1], 1), true);
  view.setInt16(9, encodeInt16Symmetric(clean.dipoleDir[2], 1), true);

  view.setUint16(11, encodeUint16Range(clean.dipoleStrength, 0, 1), true);

  view.setInt16(
    13,
    encodeInt16Symmetric(clean.dipoleVel[0], MAX_DIPOLE_VEL),
    true,
  );
  view.setInt16(
    15,
    encodeInt16Symmetric(clean.dipoleVel[1], MAX_DIPOLE_VEL),
    true,
  );
  view.setInt16(
    17,
    encodeInt16Symmetric(clean.dipoleVel[2], MAX_DIPOLE_VEL),
    true,
  );

  view.setUint16(19, encodeUint16Range(clean.audio.bass, 0, 1), true);
  view.setUint16(21, encodeUint16Range(clean.audio.mid, 0, 1), true);
  view.setUint16(23, encodeUint16Range(clean.audio.treble, 0, 1), true);
  view.setUint16(25, encodeUint16Range(clean.audio.pulse, 0, 1), true);
  view.setUint16(27, encodeUint16Range(clean.audio.audioEnergy, 0, 1), true);
  view.setUint16(29, encodeUint16Range(clean.audio.peakHz, 0, MAX_PEAK_HZ), true);

  view.setInt16(31, encodeInt16Symmetric(clean.ringAngles.outer, Math.PI), true);
  view.setInt16(33, encodeInt16Symmetric(clean.ringAngles.inner, Math.PI), true);

  view.setInt16(
    35,
    encodeInt16Symmetric(clean.cameraPose.position[0], CAMERA_POS_RANGE),
    true,
  );
  view.setInt16(
    37,
    encodeInt16Symmetric(clean.cameraPose.position[1], CAMERA_POS_RANGE),
    true,
  );
  view.setInt16(
    39,
    encodeInt16Symmetric(clean.cameraPose.position[2], CAMERA_POS_RANGE),
    true,
  );

  view.setInt16(
    41,
    encodeInt16Symmetric(clean.cameraPose.target[0], CAMERA_TARGET_RANGE),
    true,
  );
  view.setInt16(
    43,
    encodeInt16Symmetric(clean.cameraPose.target[1], CAMERA_TARGET_RANGE),
    true,
  );
  view.setInt16(
    45,
    encodeInt16Symmetric(clean.cameraPose.target[2], CAMERA_TARGET_RANGE),
    true,
  );

  view.setUint16(
    47,
    encodeUint16Range(
      clean.reactivityGain,
      MIN_REACTIVITY_GAIN,
      MAX_REACTIVITY_GAIN,
    ),
    true,
  );

  view.setUint8(49, computeChecksum(bytes));

  return `${TOKEN_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function decodeSculpturePreset(token: string): PresetDecodeResult {
  if (typeof token !== "string" || token.length === 0) {
    return { ok: false, error: "Preset token is empty." };
  }

  if (!token.startsWith(TOKEN_PREFIX)) {
    return {
      ok: false,
      error: `Unsupported preset version (expected "${TOKEN_PREFIX}").`,
    };
  }

  const payload = token.slice(TOKEN_PREFIX.length);
  const bytes = base64UrlToBytes(payload);
  if (bytes === null) {
    return {
      ok: false,
      error: "Preset payload is not valid fixed-length Base64URL data.",
    };
  }

  const expectedChecksum = computeChecksum(bytes);
  const actualChecksum = bytes[PRESET_BINARY_BYTE_LENGTH - 1] ?? -1;
  if (actualChecksum !== expectedChecksum) {
    return { ok: false, error: "Preset checksum mismatch." };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = view.getUint8(0);
  if ((flags & RESERVED_FLAG_MASK) !== 0) {
    return { ok: false, error: "Preset flags contain unsupported bits." };
  }

  const materialIdx = flags & 0x03;
  const material: MaterialId | undefined = MATERIAL_ORDER[materialIdx];
  if (material === undefined) {
    return { ok: false, error: "Preset material index is out of range." };
  }

  const frozen = (flags & 0x04) !== 0;
  const time = view.getFloat32(1, true);
  if (!Number.isFinite(time)) {
    return { ok: false, error: "Preset timestamp is not finite." };
  }

  const rawSnapshot: SculptureSnapshot = {
    material,
    frozen,
    time,
    dipoleDir: [
      decodeInt16Symmetric(view.getInt16(5, true), 1),
      decodeInt16Symmetric(view.getInt16(7, true), 1),
      decodeInt16Symmetric(view.getInt16(9, true), 1),
    ],
    dipoleStrength: decodeUint16Range(view.getUint16(11, true), 0, 1),
    dipoleVel: [
      decodeInt16Symmetric(view.getInt16(13, true), MAX_DIPOLE_VEL),
      decodeInt16Symmetric(view.getInt16(15, true), MAX_DIPOLE_VEL),
      decodeInt16Symmetric(view.getInt16(17, true), MAX_DIPOLE_VEL),
    ],
    audio: {
      bass: decodeUint16Range(view.getUint16(19, true), 0, 1),
      mid: decodeUint16Range(view.getUint16(21, true), 0, 1),
      treble: decodeUint16Range(view.getUint16(23, true), 0, 1),
      pulse: decodeUint16Range(view.getUint16(25, true), 0, 1),
      audioEnergy: decodeUint16Range(view.getUint16(27, true), 0, 1),
      peakHz: decodeUint16Range(view.getUint16(29, true), 0, MAX_PEAK_HZ),
    },
    ringAngles: {
      outer: decodeInt16Symmetric(view.getInt16(31, true), Math.PI),
      inner: decodeInt16Symmetric(view.getInt16(33, true), Math.PI),
    },
    cameraPose: {
      position: [
        decodeInt16Symmetric(view.getInt16(35, true), CAMERA_POS_RANGE),
        decodeInt16Symmetric(view.getInt16(37, true), CAMERA_POS_RANGE),
        decodeInt16Symmetric(view.getInt16(39, true), CAMERA_POS_RANGE),
      ],
      target: [
        decodeInt16Symmetric(view.getInt16(41, true), CAMERA_TARGET_RANGE),
        decodeInt16Symmetric(view.getInt16(43, true), CAMERA_TARGET_RANGE),
        decodeInt16Symmetric(view.getInt16(45, true), CAMERA_TARGET_RANGE),
      ],
    },
    reactivityGain: decodeUint16Range(
      view.getUint16(47, true),
      MIN_REACTIVITY_GAIN,
      MAX_REACTIVITY_GAIN,
    ),
  };

  return {
    ok: true,
    snapshot: sanitizeSculptureSnapshot(rawSnapshot),
  };
}

export function buildPresetShareUrl(
  originAndPath: string,
  snapshot: SculptureSnapshot,
): string {
  const token = encodeSculpturePreset(snapshot);

  try {
    const url = new URL(originAndPath);
    url.searchParams.set(PRESET_QUERY_PARAM, token);
    return url.toString();
  } catch {
    const relativeUrl = new URL(originAndPath, "https://aether.local");
    relativeUrl.searchParams.set(PRESET_QUERY_PARAM, token);
    return `${relativeUrl.pathname}${relativeUrl.search}${relativeUrl.hash}`;
  }
}
