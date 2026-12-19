import { describe, expect, it } from "vitest";
import {
  FERRO_FIELD_CONFIG,
  buildTangentBasis,
  createInitialDipoleState,
  evaluateFerroDisplacement,
  evaluateFerroNormal,
  hash33,
  stepDipoleSpring,
  type FerroFieldParams,
  type Vec3Tuple,
} from "@/scene/ferroFieldMath";

function baseParams(overrides: Partial<FerroFieldParams> = {}): FerroFieldParams {
  return {
    time: 1.25,
    dipoleDir: [0, 1, 0],
    dipoleVel: [0, 0, 0],
    dipoleStrength: 0.75,
    bass: 0,
    mid: 0,
    treble: 0,
    pulse: 0,
    ...overrides,
  };
}

function dot(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function len(a: Vec3Tuple): number {
  return Math.hypot(a[0], a[1], a[2]);
}

describe("ferroFieldMath", () => {
  it("produces deterministic bounded hash33 outputs", () => {
    const a = hash33(3, -7, 12);
    const b = hash33(3, -7, 12);
    expect(a).toEqual(b);
    for (const c of a) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(1);
    }
  });

  it("produces deterministic spike displacements safely inside the inner containment ring", () => {
    const params = baseParams({ dipoleStrength: 1.0, bass: 0.4, pulse: 0.3 });
    const first = evaluateFerroDisplacement([0.3, 0.8, 0.5], params);
    const second = evaluateFerroDisplacement([0.3, 0.8, 0.5], params);
    expect(first).toEqual(second);

    // Sample Fibonacci sphere to verify global radius bounds
    const samples = 240;
    const golden = Math.PI * (3 - Math.sqrt(5));
    let minR = Infinity;
    let maxR = -Infinity;

    for (let i = 0; i < samples; i++) {
      const y = 1 - (i / (samples - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      const dir: Vec3Tuple = [Math.cos(theta) * r, y, Math.sin(theta) * r];
      const sample = evaluateFerroDisplacement(dir, params);
      minR = Math.min(minR, sample.radius);
      maxR = Math.max(maxR, sample.radius);
      expect(sample.radius).toBeLessThanOrEqual(FERRO_FIELD_CONFIG.maxSafeRadius + 1e-6);
      expect(sample.radius).toBeGreaterThan(0.5);
    }

    // Ensure distinct spike relief exists (not a flat sphere)
    expect(maxR - minR).toBeGreaterThan(0.18);
  });

  it("amplifies spike height in the magnetic dipole hemisphere", () => {
    const low = baseParams({ dipoleDir: [0, 1, 0], dipoleStrength: 0.0 });
    const high = baseParams({ dipoleDir: [0, 1, 0], dipoleStrength: 1.0 });

    const dir: Vec3Tuple = [0.05, 0.99, 0.05];
    const sLow = evaluateFerroDisplacement(dir, low);
    const sHigh = evaluateFerroDisplacement(dir, high);

    expect(sHigh.spikeHeight).toBeGreaterThanOrEqual(sLow.spikeHeight);
    expect(sHigh.radius).toBeGreaterThan(sLow.radius);
  });

  it("builds a singularity-free orthonormal tangent frame including at the poles", () => {
    for (const dir of [
      [0, 1, 0] as Vec3Tuple,
      [0, -1, 0] as Vec3Tuple,
      [1, 0, 0] as Vec3Tuple,
      [0.57735, 0.57735, 0.57735] as Vec3Tuple,
    ]) {
      const { t1, t2 } = buildTangentBasis(dir);
      expect(len(t1)).toBeCloseTo(1, 5);
      expect(len(t2)).toBeCloseTo(1, 5);
      expect(Math.abs(dot(t1, t2))).toBeLessThan(1e-5);
      expect(Math.abs(dot(t1, dir))).toBeLessThan(1e-5);
      expect(Math.abs(dot(t2, dir))).toBeLessThan(1e-5);
    }
  });

  it("computes normalized outward-facing finite-difference normals", () => {
    const params = baseParams({ dipoleStrength: 0.65 });
    for (const dir of [
      [0, 1, 0] as Vec3Tuple,
      [0, -1, 0] as Vec3Tuple,
      [0.6, 0.5, 0.62] as Vec3Tuple,
      [-0.7, 0.2, 0.68] as Vec3Tuple,
    ]) {
      const dLen = len(dir);
      const unit: Vec3Tuple = [dir[0] / dLen, dir[1] / dLen, dir[2] / dLen];
      const n = evaluateFerroNormal(unit, params);
      expect(len(n)).toBeCloseTo(1, 5);
      expect(dot(n, unit)).toBeGreaterThan(0);
    }
  });

  it("converges smoothly and stays stable under large dt spikes in stepDipoleSpring", () => {
    const state = createInitialDipoleState();
    const target: Vec3Tuple = [1, 0, 0];

    // Huge dt should be clamped internally and stay finite & unit-length
    stepDipoleSpring(state, target, 0.9, 5.0);
    expect(Number.isFinite(state.dir[0])).toBe(true);
    expect(len(state.dir)).toBeCloseTo(1, 5);

    for (let i = 0; i < 180; i++) {
      stepDipoleSpring(state, target, 0.9, 1 / 60);
    }
    expect(dot(state.dir, target)).toBeGreaterThan(0.995);
    expect(state.strength).toBeCloseTo(0.9, 2);
    expect(state.dipoleTesla).toBeGreaterThan(0.8);
    expect(state.dipoleTesla).toBeLessThan(1.6);
  });
});
