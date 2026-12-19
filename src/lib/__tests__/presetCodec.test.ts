import { describe, expect, it } from "vitest";
import { MATERIAL_ORDER } from "@/scene/materialPresets";
import {
  CAMERA_MAX_DISTANCE,
  CAMERA_MIN_DISTANCE,
  DEFAULT_CAMERA_POS,
  MAX_DIPOLE_VEL,
  computeDipoleTesla,
  createDefaultSculptureSnapshot,
  sanitizeSculptureSnapshot,
  snapshotToFerroFieldParams,
  type SculptureSnapshot,
} from "@/scene/sculptureSnapshot";
import {
  GALLERY_PRESETS,
  PRESET_BINARY_BYTE_LENGTH,
  PRESET_CODEC_VERSION,
  PRESET_QUERY_PARAM,
  buildPresetShareUrl,
  decodeSculpturePreset,
  encodeSculpturePreset,
} from "@/lib/presetCodec";

function vecDistance(
  a: [number, number, number],
  b: [number, number, number],
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function expectSnapshotClose(
  actual: SculptureSnapshot,
  expected: SculptureSnapshot,
): void {
  expect(actual.material).toBe(expected.material);
  expect(actual.frozen).toBe(expected.frozen);
  expect(actual.time).toBeCloseTo(expected.time, 3);

  for (let i = 0; i < 3; i++) {
    expect(actual.dipoleDir[i] ?? 0).toBeCloseTo(
      expected.dipoleDir[i] ?? 0,
      3,
    );
    expect(actual.dipoleVel[i] ?? 0).toBeCloseTo(
      expected.dipoleVel[i] ?? 0,
      3,
    );
    expect(actual.cameraPose.position[i] ?? 0).toBeCloseTo(
      expected.cameraPose.position[i] ?? 0,
      2,
    );
    expect(actual.cameraPose.target[i] ?? 0).toBeCloseTo(
      expected.cameraPose.target[i] ?? 0,
      3,
    );
  }

  expect(actual.dipoleStrength).toBeCloseTo(expected.dipoleStrength, 4);
  expect(actual.audio.bass).toBeCloseTo(expected.audio.bass, 4);
  expect(actual.audio.mid).toBeCloseTo(expected.audio.mid, 4);
  expect(actual.audio.treble).toBeCloseTo(expected.audio.treble, 4);
  expect(actual.audio.pulse).toBeCloseTo(expected.audio.pulse, 4);
  expect(actual.audio.audioEnergy).toBeCloseTo(expected.audio.audioEnergy, 4);
  expect(Math.abs(actual.audio.peakHz - expected.audio.peakHz)).toBeLessThan(1);

  expect(actual.ringAngles.outer).toBeCloseTo(expected.ringAngles.outer, 3);
  expect(actual.ringAngles.inner).toBeCloseTo(expected.ringAngles.inner, 3);
  expect(actual.reactivityGain).toBeCloseTo(expected.reactivityGain, 4);
}

describe("sculptureSnapshot", () => {
  it("computes dipole tesla matching ferroFieldMath formula", () => {
    expect(computeDipoleTesla(0, [0, 0, 0])).toBeCloseTo(0.38, 6);
    expect(computeDipoleTesla(1, [0, 0, 0])).toBeCloseTo(1.24, 6);
    expect(computeDipoleTesla(1, [MAX_DIPOLE_VEL, 0, 0])).toBeCloseTo(1.48, 6);
    expect(computeDipoleTesla(0.5, [100, 0, 0])).toBeCloseTo(
      0.38 + 0.5 * 0.86 + 0.24,
      6,
    );
  });

  it("sanitizes NaN, Infinity, invalid materials, and out-of-range values", () => {
    const sanitized = sanitizeSculptureSnapshot({
      material: "titanium" as SculptureSnapshot["material"],
      frozen: undefined,
      time: Number.NaN,
      dipoleDir: [0, 0, 0],
      dipoleStrength: Number.POSITIVE_INFINITY,
      dipoleVel: [12, Number.NaN, -12],
      audio: {
        bass: -2,
        mid: 1.5,
        treble: Number.NaN,
        pulse: Number.POSITIVE_INFINITY,
        audioEnergy: 0.42,
        peakHz: 50000,
      },
      ringAngles: {
        outer: Math.PI * 3.5,
        inner: Number.NEGATIVE_INFINITY,
      },
      cameraPose: {
        position: [Number.NaN, 1, 2],
        target: [99, -99, Number.NaN],
      },
      reactivityGain: 99,
    });

    expect(sanitized.material).toBe("obsidian");
    expect(sanitized.frozen).toBe(false);
    expect(sanitized.time).toBe(0);
    expect(vecDistance(sanitized.dipoleDir, [0, 0, 0])).toBeCloseTo(1, 6);
    expect(sanitized.dipoleStrength).toBe(0.42);
    expect(Math.hypot(...sanitized.dipoleVel)).toBeCloseTo(MAX_DIPOLE_VEL, 6);
    expect(sanitized.dipoleVel[1]).toBe(0);

    expect(sanitized.audio).toEqual({
      bass: 0,
      mid: 1,
      treble: 0,
      pulse: 0,
      audioEnergy: 0.42,
      peakHz: 20000,
    });

    expect(sanitized.ringAngles.outer).toBeCloseTo(-Math.PI * 0.5, 6);
    expect(sanitized.ringAngles.inner).toBe(0);

    expect(sanitized.cameraPose.target).toEqual([1.5, -1.5, 0]);
    const camDist = vecDistance(
      sanitized.cameraPose.position,
      sanitized.cameraPose.target,
    );
    expect(camDist).toBeGreaterThanOrEqual(CAMERA_MIN_DISTANCE - 1e-6);
    expect(camDist).toBeLessThanOrEqual(CAMERA_MAX_DISTANCE + 1e-6);
    expect(sanitized.reactivityGain).toBe(2.0);
  });

  it("clamps camera distance into [3.6, 9.5] and recovers from degenerate position", () => {
    const tooClose = sanitizeSculptureSnapshot({
      cameraPose: {
        position: [0, 0, 1.0],
        target: [0, 0, 0],
      },
    });
    expect(
      vecDistance(tooClose.cameraPose.position, tooClose.cameraPose.target),
    ).toBeCloseTo(CAMERA_MIN_DISTANCE, 6);

    const tooFar = sanitizeSculptureSnapshot({
      cameraPose: {
        position: [0, 0, 25],
        target: [0, 0, 0],
      },
    });
    expect(
      vecDistance(tooFar.cameraPose.position, tooFar.cameraPose.target),
    ).toBeCloseTo(CAMERA_MAX_DISTANCE, 6);

    const degenerate = sanitizeSculptureSnapshot({
      cameraPose: {
        position: [0, 0, 0],
        target: [0, 0, 0],
      },
    });
    expect(degenerate.cameraPose.position).toEqual(DEFAULT_CAMERA_POS);
  });

  it("converts snapshot into cloned FerroFieldParams", () => {
    const snapshot = createDefaultSculptureSnapshot();
    const params = snapshotToFerroFieldParams(snapshot);
    params.dipoleDir[0] = 999;
    expect(snapshot.dipoleDir[0]).not.toBe(999);
    expect(params.time).toBe(snapshot.time);
    expect(params.dipoleStrength).toBe(snapshot.dipoleStrength);
  });
});

describe("presetCodec", () => {
  it("uses fixed 50-byte binary format encoded as a 70-character v1_ token", () => {
    expect(PRESET_BINARY_BYTE_LENGTH).toBe(50);
    expect(PRESET_CODEC_VERSION).toBe("v1");
    expect(PRESET_QUERY_PARAM).toBe("s");

    const token = encodeSculpturePreset(createDefaultSculptureSnapshot());
    expect(token.startsWith("v1_")).toBe(true);
    expect(token.length).toBeLessThan(350);
    expect(token.length).toBe(70);
    expect(token).not.toContain("=");
    expect(token).not.toContain("+");
    expect(token).not.toContain("/");
  });

  it("round-trips all 4 materials across both frozen and live states", () => {
    for (const [idx, material] of MATERIAL_ORDER.entries()) {
      for (const frozen of [false, true]) {
        const len = Math.hypot(0.3 + idx * 0.1, 0.7, -0.4);
        const snapshot: SculptureSnapshot = {
          material,
          frozen,
          time: 12.345 + idx * 17.5,
          dipoleDir: [
            (0.3 + idx * 0.1) / len,
            0.7 / len,
            -0.4 / len,
          ],
          dipoleStrength: 0.2 + idx * 0.25,
          dipoleVel: [-2.5 + idx, 1.25 - idx * 0.4, 0.8],
          audio: {
            bass: 0.1 + idx * 0.2,
            mid: 0.9 - idx * 0.15,
            treble: 0.35 + idx * 0.18,
            pulse: frozen ? 0.88 : 0.12,
            audioEnergy: 0.45 + idx * 0.12,
            peakHz: 110 + idx * 1950,
          },
          ringAngles: {
            outer: -1.8 + idx * 1.1,
            inner: 2.1 - idx * 1.2,
          },
          cameraPose: {
            position: [idx - 1.5, 2.8, 4.6],
            target: [0.15 * (idx - 1.5), -0.1, 0.2],
          },
          reactivityGain: 0.75 + idx * 0.35,
        };

        const token = encodeSculpturePreset(snapshot);
        expect(token.length).toBe(70);

        const decoded = decodeSculpturePreset(token);
        expect(decoded.ok).toBe(true);
        if (decoded.ok) {
          expectSnapshotClose(decoded.snapshot, snapshot);
        }
      }
    }
  });

  it("round-trips all 4 curated GALLERY_PRESETS cleanly", () => {
    expect(GALLERY_PRESETS).toHaveLength(4);
    expect(GALLERY_PRESETS.map((p) => p.id)).toEqual([
      "obsidian-corona",
      "bismuth-bloom",
      "mercury-ripple",
      "plasma-lens",
    ]);

    for (const preset of GALLERY_PRESETS) {
      expect(preset.snapshot.frozen).toBe(true);
      const token = encodeSculpturePreset(preset.snapshot);
      expect(token.length).toBe(70);

      const decoded = decodeSculpturePreset(token);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) {
        expectSnapshotClose(decoded.snapshot, preset.snapshot);
      }
    }
  });

  it("rejects empty, wrong-version, invalid Base64, truncated, and tampered tokens", () => {
    const validToken = encodeSculpturePreset(createDefaultSculptureSnapshot());

    expect(decodeSculpturePreset("").ok).toBe(false);
    expect(decodeSculpturePreset(`v2_${validToken.slice(3)}`).ok).toBe(false);
    expect(decodeSculpturePreset(validToken.slice(3)).ok).toBe(false);
    expect(decodeSculpturePreset(validToken.slice(0, -1)).ok).toBe(false);
    expect(decodeSculpturePreset(`${validToken}A`).ok).toBe(false);
    expect(decodeSculpturePreset(`v1_${"!@#".repeat(22)}A`).ok).toBe(false);

    // Flip a character in the encoded payload to tamper with data/checksum
    const chars = validToken.split("");
    const targetIdx = 12;
    const original = chars[targetIdx] ?? "A";
    chars[targetIdx] = original === "A" ? "B" : "A";
    expect(decodeSculpturePreset(chars.join("")).ok).toBe(false);
  });

  it("builds share URLs with ?s=v1_... preserving origin, path, and hash", () => {
    const firstPreset = GALLERY_PRESETS[0];
    if (!firstPreset) throw new Error("Expected at least one gallery preset");
    const snapshot = firstPreset.snapshot;
    const expectedToken = encodeSculpturePreset(snapshot);

    const absoluteUrl = buildPresetShareUrl(
      "https://aether-01.example/studio?existing=1#hero",
      snapshot,
    );
    const parsed = new URL(absoluteUrl);
    expect(parsed.origin).toBe("https://aether-01.example");
    expect(parsed.pathname).toBe("/studio");
    expect(parsed.searchParams.get("existing")).toBe("1");
    expect(parsed.searchParams.get(PRESET_QUERY_PARAM)).toBe(expectedToken);
    expect(parsed.hash).toBe("#hero");

    const cleanUrl = buildPresetShareUrl("https://aether-01.example/", snapshot);
    expect(cleanUrl).toBe(`https://aether-01.example/?s=${expectedToken}`);
    expect(cleanUrl).toContain("?s=v1_");
  });
});
