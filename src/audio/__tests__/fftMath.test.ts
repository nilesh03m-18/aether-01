import { describe, expect, it } from "vitest";
import {
  FFT_SIZE,
  binToHz,
  buildLogBandTable,
  clampMasterVolume,
  clampMicSensitivity,
  clampReactivityGain,
  computeBandEnergy,
  createEmptyAudioFeatures,
  createFftProcessorState,
  decayFftStateInto,
  estimatePeakHz,
  hzToBin,
  processFftFrameInto,
  stepAsymmetricEnvelope,
  stepSpectralFluxPulse,
} from "@/audio/fftMath";

/**
 * Generates a synthetic Gaussian FFT lobe centered at `targetHz` so we can
 * verify both exact bin-aligned and inter-bin parabolic interpolation.
 */
function buildSyntheticSpectrum(
  targetHz: number,
  sampleRate: number,
  peakByte: number = 220,
  sigmaBins: number = 1.15,
  fftSize: number = FFT_SIZE,
): Uint8Array {
  const binCount = fftSize >> 1;
  const spectrum = new Uint8Array(binCount);
  const centerBin = (targetHz * fftSize) / sampleRate;

  for (let k = 0; k < binCount; k++) {
    const d = k - centerBin;
    const val = Math.round(peakByte * Math.exp(-(d * d) / (2 * sigmaBins * sigmaBins)));
    spectrum[k] = Math.min(255, Math.max(0, val));
  }
  return spectrum;
}

describe("fftMath", () => {
  it("maps frequency bins to Hz accurately at 44.1kHz and 48kHz", () => {
    for (const sr of [44100, 48000]) {
      const binRes = sr / FFT_SIZE;
      expect(binToHz(0, sr, FFT_SIZE)).toBe(0);
      expect(binToHz(1, sr, FFT_SIZE)).toBeCloseTo(binRes, 6);
      expect(binToHz(10, sr, FFT_SIZE)).toBeCloseTo(10 * binRes, 6);

      const targetHz = 1000;
      const bin = hzToBin(targetHz, sr, FFT_SIZE);
      expect(Math.abs(binToHz(bin, sr, FFT_SIZE) - targetHz)).toBeLessThanOrEqual(
        binRes * 0.5 + 1e-6,
      );
      expect(hzToBin(-50, sr, FFT_SIZE)).toBe(0);
      expect(hzToBin(100000, sr, FFT_SIZE)).toBe((FFT_SIZE >> 1) - 1);
    }
  });

  it("separates bass, mid, and treble band energy cleanly on synthetic sine spectra", () => {
    for (const sr of [44100, 48000]) {
      const table = buildLogBandTable(sr, FFT_SIZE);

      const bassTone = buildSyntheticSpectrum(80, sr, 230, 0.9);
      expect(computeBandEnergy(bassTone, table.bass)).toBeGreaterThan(0.35);
      expect(computeBandEnergy(bassTone, table.mid)).toBeLessThan(0.03);
      expect(computeBandEnergy(bassTone, table.treble)).toBeLessThan(0.01);

      const midTone = buildSyntheticSpectrum(600, sr, 230, 0.9);
      expect(computeBandEnergy(midTone, table.mid)).toBeGreaterThan(0.3);
      expect(computeBandEnergy(midTone, table.bass)).toBeLessThan(0.02);
      expect(computeBandEnergy(midTone, table.treble)).toBeLessThan(0.01);

      const trebleTone = buildSyntheticSpectrum(5000, sr, 230, 0.9);
      expect(computeBandEnergy(trebleTone, table.treble)).toBeGreaterThan(0.3);
      expect(computeBandEnergy(trebleTone, table.bass)).toBeLessThan(0.01);
      expect(computeBandEnergy(trebleTone, table.mid)).toBeLessThan(0.01);
    }
  });

  it("estimates dominant peak Hz accurately via parabolic interpolation", () => {
    for (const sr of [44100, 48000]) {
      // Exact on-bin frequency
      const onBinHz = binToHz(12, sr, FFT_SIZE);
      const onBinSpec = buildSyntheticSpectrum(onBinHz, sr, 220, 1.1);
      expect(estimatePeakHz(onBinSpec, sr, FFT_SIZE)).toBeCloseTo(onBinHz, 1);

      // Inter-bin frequency (+0.38 bin offset)
      const offBinHz = binToHz(20.38, sr, FFT_SIZE);
      const offBinSpec = buildSyntheticSpectrum(offBinHz, sr, 220, 1.25);
      const est = estimatePeakHz(offBinSpec, sr, FFT_SIZE);
      expect(Math.abs(est - offBinHz)).toBeLessThan(4.0);

      // Silence below noise floor returns 0
      const silence = new Uint8Array(FFT_SIZE >> 1);
      silence.fill(3);
      expect(estimatePeakHz(silence, sr, FFT_SIZE)).toBe(0);
    }
  });

  it("detects spectral flux transient impulses on sudden kicks and decays smoothly", () => {
    const sr = 48000;
    const table = buildLogBandTable(sr, FFT_SIZE);
    const state = createFftProcessorState(table);
    const quiet = new Uint8Array(FFT_SIZE >> 1);
    const kick = buildSyntheticSpectrum(65, sr, 240, 2.2);

    // Baseline silent frames stay near 0
    expect(stepSpectralFluxPulse(state, quiet, table, 1 / 60)).toBe(0);
    expect(stepSpectralFluxPulse(state, quiet, table, 1 / 60)).toBe(0);

    // Sudden bass kick spikes pulse sharply
    const spike = stepSpectralFluxPulse(state, kick, table, 1 / 60);
    expect(spike).toBeGreaterThan(0.45);
    expect(spike).toBeLessThanOrEqual(1);

    // Subsequent frames decay exponentially
    let prev = spike;
    for (let i = 0; i < 20; i++) {
      const next = stepSpectralFluxPulse(state, quiet, table, 1 / 60);
      expect(next).toBeLessThanOrEqual(prev);
      prev = next;
    }
    expect(prev).toBeLessThan(0.25);
  });

  it("applies frame-rate-independent asymmetric attack/release smoothing", () => {
    // Attack responds faster than release
    const attackStep = stepAsymmetricEnvelope(0, 1, 1 / 60, 0.35, 0.08);
    const releaseStep = 1 - stepAsymmetricEnvelope(1, 0, 1 / 60, 0.35, 0.08);
    expect(attackStep).toBeCloseTo(0.35, 4);
    expect(releaseStep).toBeCloseTo(0.08, 4);
    expect(attackStep).toBeGreaterThan(releaseStep);

    // Two 120Hz steps match one 60Hz step closely
    let v120 = 0;
    v120 = stepAsymmetricEnvelope(v120, 1, 1 / 120, 0.35, 0.08);
    v120 = stepAsymmetricEnvelope(v120, 1, 1 / 120, 0.35, 0.08);
    expect(v120).toBeCloseTo(attackStep, 4);

    // Bounds enforced
    expect(stepAsymmetricEnvelope(0.9, 5, 0.05)).toBeLessThanOrEqual(1);
    expect(stepAsymmetricEnvelope(0.1, -5, 0.05)).toBeGreaterThanOrEqual(0);
  });

  it("processes and decays AudioFeatures in place without allocations", () => {
    const sr = 48000;
    const table = buildLogBandTable(sr, FFT_SIZE);
    const state = createFftProcessorState(table);
    const out = createEmptyAudioFeatures();
    const spec = buildSyntheticSpectrum(110, sr, 210, 1.3);

    const sameRef = processFftFrameInto(state, spec, null, table, 1 / 60, 1.2, out);
    expect(sameRef).toBe(out);
    expect(out.bass).toBeGreaterThan(0.1);
    expect(out.energy).toBeGreaterThan(0);
    expect(out.peakHz).toBeGreaterThan(95);
    expect(out.peakHz).toBeLessThan(125);

    const decayedRef = decayFftStateInto(state, 0.05, out);
    expect(decayedRef).toBe(out);
    expect(out.peakHz).toBe(0);
  });

  it("clamps reactivity gain, mic sensitivity, and master volume safely", () => {
    expect(clampReactivityGain(0.1)).toBe(0.5);
    expect(clampReactivityGain(1.4)).toBe(1.4);
    expect(clampReactivityGain(5.0)).toBe(2.0);
    expect(clampReactivityGain(Number.NaN)).toBe(0.5);

    expect(clampMicSensitivity(0.0)).toBe(0.5);
    expect(clampMicSensitivity(2.2)).toBe(2.2);
    expect(clampMicSensitivity(9.0)).toBe(3.0);

    expect(clampMasterVolume(-1)).toBe(0);
    expect(clampMasterVolume(0.65)).toBe(0.65);
    expect(clampMasterVolume(3)).toBe(1);
  });
});
