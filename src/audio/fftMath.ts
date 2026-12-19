/**
 * Pure TypeScript Web Audio DSP math module (zero DOM, Web Audio, or Three.js
 * imports) for deterministic feature extraction and unit testing.
 */

export const FFT_SIZE = 2048;
export const FFT_SMOOTHING = 0.78;
export const PEAK_NOISE_FLOOR = 8;
export const DEFAULT_ATTACK_60 = 0.35;
export const DEFAULT_RELEASE_60 = 0.08;

export const BAND_RANGES = {
  bass: [20, 160],
  mid: [160, 1800],
  treble: [1800, 14000],
} as const;

export interface AudioFeatures {
  bass: number;
  mid: number;
  treble: number;
  pulse: number;
  energy: number;
  peakHz: number;
  rms: number;
}

export interface LogBandSlice {
  startBin: number;
  endBin: number;
  weights: Float32Array;
  weightSum: number;
}

export interface LogBandTable {
  sampleRate: number;
  fftSize: number;
  binCount: number;
  bass: LogBandSlice;
  mid: LogBandSlice;
  treble: LogBandSlice;
  peakMinBin: number;
  peakMaxBin: number;
}

export interface FftProcessorState {
  prevLowMidBins: Float32Array;
  fluxAvg: number;
  pulse: number;
  smoothedPeakHz: number;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  rms: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function createEmptyAudioFeatures(): AudioFeatures {
  return {
    bass: 0,
    mid: 0,
    treble: 0,
    pulse: 0,
    energy: 0,
    peakHz: 0,
    rms: 0,
  };
}

export function clampReactivityGain(value: number): number {
  return clamp(value, 0.5, 2.0);
}

export function clampMicSensitivity(value: number): number {
  return clamp(value, 0.5, 3.0);
}

export function clampMasterVolume(value: number): number {
  return clamp(value, 0, 1);
}

export function binToHz(
  binIndex: number,
  sampleRate: number,
  fftSize: number = FFT_SIZE,
): number {
  return (binIndex * sampleRate) / fftSize;
}

export function hzToBin(
  hz: number,
  sampleRate: number,
  fftSize: number = FFT_SIZE,
): number {
  const maxBin = Math.max(0, (fftSize >> 1) - 1);
  if (sampleRate <= 0) return 0;
  const raw = Math.round((hz * fftSize) / sampleRate);
  if (raw < 0) return 0;
  if (raw > maxBin) return maxBin;
  return raw;
}

function buildBandSlice(startBin: number, endBin: number): LogBandSlice {
  const safeEnd = Math.max(startBin, endBin);
  const count = safeEnd - startBin + 1;
  const weights = new Float32Array(count);
  let weightSum = 0;

  for (let i = 0; i < count; i++) {
    const k = startBin + i;
    const w = Math.log2((k + 0.5) / Math.max(k - 0.5, 0.5));
    weights[i] = w;
    weightSum += w;
  }

  return {
    startBin,
    endBin: safeEnd,
    weights,
    weightSum: Math.max(weightSum, 1e-6),
  };
}

/**
 * Pre-computes contiguous, non-overlapping logarithmic perceptual weight tables
 * once at initialization so the 60fps loop performs zero `Math.log2` calls and
 * zero heap allocations.
 */
export function buildLogBandTable(
  sampleRate: number,
  fftSize: number = FFT_SIZE,
): LogBandTable {
  const binCount = fftSize >> 1;
  const bassStart = Math.max(1, hzToBin(BAND_RANGES.bass[0], sampleRate, fftSize));
  const bassEnd = Math.max(
    bassStart,
    hzToBin(BAND_RANGES.bass[1], sampleRate, fftSize),
  );

  const midStart = Math.max(
    bassEnd + 1,
    hzToBin(BAND_RANGES.mid[0], sampleRate, fftSize),
  );
  const midEnd = Math.max(
    midStart,
    hzToBin(BAND_RANGES.mid[1], sampleRate, fftSize),
  );

  const trebleStart = Math.max(
    midEnd + 1,
    hzToBin(BAND_RANGES.treble[0], sampleRate, fftSize),
  );
  const trebleEnd = Math.max(
    trebleStart,
    Math.min(binCount - 1, hzToBin(BAND_RANGES.treble[1], sampleRate, fftSize)),
  );

  return {
    sampleRate,
    fftSize,
    binCount,
    bass: buildBandSlice(bassStart, bassEnd),
    mid: buildBandSlice(midStart, midEnd),
    treble: buildBandSlice(trebleStart, trebleEnd),
    peakMinBin: bassStart,
    peakMaxBin: trebleEnd,
  };
}

/**
 * Extracts normalized `[0, 1]` band energy blending log-weighted RMS (65%) with
 * band peak (35%) so both dense mixes and isolated pure tones read accurately.
 */
export function computeBandEnergy(
  freqData: Uint8Array,
  slice: LogBandSlice,
): number {
  let weightedSqSum = 0;
  let peakNorm = 0;
  const weights = slice.weights;

  for (let bin = slice.startBin; bin <= slice.endBin; bin++) {
    const norm = (freqData[bin] ?? 0) / 255;
    const w = weights[bin - slice.startBin] ?? 0;
    weightedSqSum += w * norm * norm;
    if (norm > peakNorm) {
      peakNorm = norm;
    }
  }

  const rmsWeighted = Math.sqrt(weightedSqSum / slice.weightSum);
  return clamp(0.65 * rmsWeighted + 0.35 * peakNorm, 0, 1);
}

/**
 * Estimates dominant frequency using 3-point parabolic interpolation around the
 * strongest FFT bin for sub-bin Hz accuracy.
 */
export function estimatePeakHz(
  freqData: Uint8Array,
  sampleRate: number,
  fftSize: number = FFT_SIZE,
  minHz: number = BAND_RANGES.bass[0],
  maxHz: number = BAND_RANGES.treble[1],
  noiseFloor: number = PEAK_NOISE_FLOOR,
): number {
  const minBin = Math.max(1, hzToBin(minHz, sampleRate, fftSize));
  const maxBin = Math.min(
    freqData.length - 1,
    Math.max(minBin, hzToBin(maxHz, sampleRate, fftSize)),
  );

  let peakBin = minBin;
  let peakMag = 0;

  for (let k = minBin; k <= maxBin; k++) {
    const mag = freqData[k] ?? 0;
    if (mag > peakMag) {
      peakMag = mag;
      peakBin = k;
    }
  }

  if (peakMag < noiseFloor) return 0;

  if (peakBin > minBin && peakBin < maxBin) {
    const alpha = freqData[peakBin - 1] ?? 0;
    const beta = peakMag;
    const gamma = freqData[peakBin + 1] ?? 0;
    const denom = alpha - 2 * beta + gamma;
    const delta =
      Math.abs(denom) > 1e-6
        ? clamp((0.5 * (alpha - gamma)) / denom, -0.5, 0.5)
        : 0;
    return binToHz(peakBin + delta, sampleRate, fftSize);
  }

  return binToHz(peakBin, sampleRate, fftSize);
}

export function computeTimeDomainRms(timeData: Float32Array): number {
  const len = timeData.length;
  if (len === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const s = timeData[i] ?? 0;
    sumSq += s * s;
  }
  return clamp(Math.sqrt(sumSq / len), 0, 1);
}

/**
 * Frame-rate-independent asymmetric attack/release envelope normalized to 60fps.
 */
export function stepAsymmetricEnvelope(
  current: number,
  target: number,
  dt: number,
  attackAt60: number = DEFAULT_ATTACK_60,
  releaseAt60: number = DEFAULT_RELEASE_60,
): number {
  const safeDt = clamp(dt, 0.001, 0.05);
  const safeTarget = clamp(target, 0, 1);
  const safeCurrent = clamp(current, 0, 1);
  const baseAlpha = safeTarget > safeCurrent ? attackAt60 : releaseAt60;
  const alpha = 1 - Math.pow(1 - baseAlpha, safeDt * 60);
  const next = clamp(safeCurrent + (safeTarget - safeCurrent) * alpha, 0, 1);
  if (safeTarget === 0 && next < 1e-4) return 0;
  return next;
}

export function createFftProcessorState(table: LogBandTable): FftProcessorState {
  const span = Math.max(1, table.mid.endBin - table.bass.startBin + 1);
  return {
    prevLowMidBins: new Float32Array(span),
    fluxAvg: 0,
    pulse: 0,
    smoothedPeakHz: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    rms: 0,
  };
}

export function resetFftProcessorState(state: FftProcessorState): void {
  state.prevLowMidBins.fill(0);
  state.fluxAvg = 0;
  state.pulse = 0;
  state.smoothedPeakHz = 0;
  state.bass = 0;
  state.mid = 0;
  state.treble = 0;
  state.energy = 0;
  state.rms = 0;
}

/**
 * Half-wave rectified spectral flux transient/beat detector across low/mid bins
 * (`20 Hz – 1,800 Hz`). Mutates `state` in place with zero heap allocations.
 */
export function stepSpectralFluxPulse(
  state: FftProcessorState,
  freqData: Uint8Array,
  table: LogBandTable,
  dt: number,
): number {
  const safeDt = clamp(dt, 0.001, 0.05);
  const startBin = table.bass.startBin;
  const endBin = table.mid.endBin;
  const prevBins = state.prevLowMidBins;
  const count = Math.max(1, endBin - startBin + 1);

  let fluxSum = 0;
  for (let bin = startBin; bin <= endBin; bin++) {
    const idx = bin - startBin;
    const cur = (freqData[bin] ?? 0) / 255;
    const prev = prevBins[idx] ?? 0;
    const diff = cur - prev;
    if (diff > 0) {
      fluxSum += diff;
    }
    prevBins[idx] = cur;
  }

  const flux = Math.min(1, (fluxSum / Math.sqrt(count)) * 1.15);
  const threshold = Math.max(0.028, state.fluxAvg * 1.45 + 0.018);

  // Smooth exponential decay of any active transient impulse
  state.pulse *= Math.exp(-safeDt * 7.5);

  if (flux > threshold) {
    const impulse = clamp((flux - threshold) / (threshold * 1.6 + 0.04), 0, 1);
    const triggerLevel = clamp(0.45 + impulse * 0.55, 0, 1);
    if (triggerLevel > state.pulse) {
      state.pulse = triggerLevel;
    }
  }

  // Rolling short-term flux average
  const avgAlpha = 1 - Math.exp(-safeDt * 4.5);
  state.fluxAvg += (flux - state.fluxAvg) * avgAlpha;

  if (state.pulse < 1e-4) {
    state.pulse = 0;
  }

  return state.pulse;
}

/**
 * Processes one FFT snapshot into `out` in place (zero allocations).
 */
export function processFftFrameInto(
  state: FftProcessorState,
  freqData: Uint8Array,
  timeData: Float32Array | null,
  table: LogBandTable,
  dt: number,
  reactivityGain: number,
  out: AudioFeatures,
): AudioFeatures {
  const safeDt = clamp(dt, 0.001, 0.05);
  const gain = clampReactivityGain(reactivityGain);

  const rawBass = clamp(computeBandEnergy(freqData, table.bass) * gain, 0, 1);
  const rawMid = clamp(computeBandEnergy(freqData, table.mid) * gain, 0, 1);
  const rawTreble = clamp(
    computeBandEnergy(freqData, table.treble) * gain,
    0,
    1,
  );
  const rawPulse = clamp(
    stepSpectralFluxPulse(state, freqData, table, safeDt) * gain,
    0,
    1,
  );
  const rawRms = timeData ? computeTimeDomainRms(timeData) : 0;

  state.bass = stepAsymmetricEnvelope(state.bass, rawBass, safeDt);
  state.mid = stepAsymmetricEnvelope(state.mid, rawMid, safeDt);
  state.treble = stepAsymmetricEnvelope(state.treble, rawTreble, safeDt);
  state.rms = stepAsymmetricEnvelope(state.rms, rawRms, safeDt);

  const targetEnergy = clamp(
    state.bass * 0.45 + state.mid * 0.35 + state.treble * 0.2,
    0,
    1,
  );
  state.energy = stepAsymmetricEnvelope(state.energy, targetEnergy, safeDt);

  const rawPeakHz = estimatePeakHz(
    freqData,
    table.sampleRate,
    table.fftSize,
    BAND_RANGES.bass[0],
    BAND_RANGES.treble[1],
    PEAK_NOISE_FLOOR,
  );

  if (rawPeakHz <= 0) {
    state.smoothedPeakHz = 0;
  } else if (state.smoothedPeakHz <= 0) {
    state.smoothedPeakHz = rawPeakHz;
  } else {
    const hzAlpha = 1 - Math.exp(-safeDt * 10);
    state.smoothedPeakHz += (rawPeakHz - state.smoothedPeakHz) * hzAlpha;
  }

  out.bass = state.bass;
  out.mid = state.mid;
  out.treble = state.treble;
  out.pulse = rawPulse;
  out.energy = state.energy;
  out.rms = state.rms;
  out.peakHz = state.smoothedPeakHz;
  return out;
}

/**
 * Smoothly decays all active FFT features to zero when paused or idle.
 */
export function decayFftStateInto(
  state: FftProcessorState,
  dt: number,
  out: AudioFeatures,
): AudioFeatures {
  const safeDt = clamp(dt, 0.001, 0.05);

  state.bass = stepAsymmetricEnvelope(state.bass, 0, safeDt);
  state.mid = stepAsymmetricEnvelope(state.mid, 0, safeDt);
  state.treble = stepAsymmetricEnvelope(state.treble, 0, safeDt);
  state.energy = stepAsymmetricEnvelope(state.energy, 0, safeDt);
  state.rms = stepAsymmetricEnvelope(state.rms, 0, safeDt);
  state.pulse *= Math.exp(-safeDt * 7.5);
  if (state.pulse < 1e-4) state.pulse = 0;
  state.fluxAvg *= Math.exp(-safeDt * 4.5);
  state.smoothedPeakHz = 0;

  // Gently bleed previous spectral memory so resuming doesn't drop or spike falsely
  const prevBins = state.prevLowMidBins;
  const binDecay = Math.exp(-safeDt * 10);
  for (let i = 0; i < prevBins.length; i++) {
    prevBins[i] = (prevBins[i] ?? 0) * binDecay;
  }

  out.bass = state.bass;
  out.mid = state.mid;
  out.treble = state.treble;
  out.pulse = state.pulse;
  out.energy = state.energy;
  out.rms = state.rms;
  out.peakHz = 0;
  return out;
}
