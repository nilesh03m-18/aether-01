import {
  FFT_SIZE,
  FFT_SMOOTHING,
  buildLogBandTable,
  createFftProcessorState,
  decayFftStateInto,
  processFftFrameInto,
  resetFftProcessorState,
  type AudioFeatures,
  type FftProcessorState,
  type LogBandTable,
} from "./fftMath";

/**
 * Zero-allocation wrapper around Web Audio `AnalyserNode`.
 * All typed array buffers and log-band weight tables are allocated once at
 * construction and reused across every 60fps animation frame.
 */
export class FftAnalyzer {
  private readonly analyser: AnalyserNode;
  private readonly frequencyData: Uint8Array<ArrayBuffer>;
  private readonly timeDomainData: Float32Array<ArrayBuffer>;
  private readonly table: LogBandTable;
  private readonly state: FftProcessorState;

  constructor(analyser: AnalyserNode, sampleRate: number) {
    this.analyser = analyser;
    this.analyser.fftSize = FFT_SIZE;
    this.analyser.smoothingTimeConstant = FFT_SMOOTHING;
    this.analyser.minDecibels = -90;
    this.analyser.maxDecibels = -12;

    this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeDomainData = new Float32Array(this.analyser.fftSize);
    this.table = buildLogBandTable(sampleRate, this.analyser.fftSize);
    this.state = createFftProcessorState(this.table);
  }

  public sampleInto(
    dt: number,
    reactivityGain: number,
    out: AudioFeatures,
  ): AudioFeatures {
    this.analyser.getByteFrequencyData(this.frequencyData);
    this.analyser.getFloatTimeDomainData(this.timeDomainData);
    return processFftFrameInto(
      this.state,
      this.frequencyData,
      this.timeDomainData,
      this.table,
      dt,
      reactivityGain,
      out,
    );
  }

  public decayInto(dt: number, out: AudioFeatures): AudioFeatures {
    return decayFftStateInto(this.state, dt, out);
  }

  public reset(): void {
    resetFftProcessorState(this.state);
  }
}
