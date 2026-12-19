import type { MaterialId } from "@/scene/materialPresets";
import {
  INITIAL_FILE_STATE,
  useAetherStore,
  type AudioMode,
  type DroneIntensity,
} from "@/store/useAetherStore";
import { FftAnalyzer } from "./fftAnalyzer";
import {
  clampMasterVolume,
  clampMicSensitivity,
  type AudioFeatures,
} from "./fftMath";
import { FilePlayer } from "./filePlayer";
import { MagneticDrone } from "./magneticDrone";
import { MicInput } from "./micInput";

type AudioContextConstructor = typeof AudioContext;

/**
 * Single unified Web Audio controller for AETHER // 01.
 *
 * Signal topology:
 *   - MicInput -> micGain -> AnalyserNode (NEVER connected to destination)
 *   - FilePlayer / MagneticDrone -> outputBus -> DynamicsCompressorNode
 *       -> AnalyserNode (pre-mute FFT tap so muting keeps visuals alive)
 *       -> masterGain -> AudioContext.destination
 */
export class AetherAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private fftAnalyzer: FftAnalyzer | null = null;
  private outputBus: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  private readonly mic = new MicInput();
  private readonly filePlayer = new FilePlayer();
  private readonly drone = new MagneticDrone();

  private activeMode: AudioMode = "idle";
  private disposed = false;

  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const win = window as Window & {
      webkitAudioContext?: AudioContextConstructor;
    };
    const AudioCtx = window.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("Web Audio API is not supported in this browser.");
    }

    const ctx = new AudioCtx();
    const analyser = ctx.createAnalyser();
    const outputBus = ctx.createGain();
    outputBus.gain.setValueAtTime(1.0, ctx.currentTime);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-14, ctx.currentTime);
    limiter.knee.setValueAtTime(18, ctx.currentTime);
    limiter.ratio.setValueAtTime(6, ctx.currentTime);
    limiter.attack.setValueAtTime(0.005, ctx.currentTime);
    limiter.release.setValueAtTime(0.15, ctx.currentTime);

    const masterGain = ctx.createGain();
    const store = useAetherStore.getState();
    const initialGain = store.muted ? 0 : store.masterVolume;
    masterGain.gain.setValueAtTime(initialGain, ctx.currentTime);

    // Parallel pre-mute FFT tap + speaker output path
    outputBus.connect(limiter);
    limiter.connect(analyser);
    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.analyser = analyser;
    this.fftAnalyzer = new FftAnalyzer(analyser, ctx.sampleRate);
    this.outputBus = outputBus;
    this.limiter = limiter;
    this.masterGain = masterGain;

    this.mic.setSensitivity(store.micSensitivity, ctx);

    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    return ctx;
  }

  private setActiveMode(mode: AudioMode): void {
    this.activeMode = mode;
    useAetherStore.getState().setAudioMode(mode);
  }

  private stopOtherSources(except: AudioMode): void {
    if (except !== "mic" && this.mic.isActive()) {
      this.mic.stop();
    }
    if (except !== "drone" && this.drone.isActive()) {
      this.drone.stop();
    }
    if (except !== "file" && this.activeMode === "file") {
      this.filePlayer.disconnect();
    }
  }

  public startDrone(): void {
    if (this.disposed) return;
    let ctx: AudioContext;
    try {
      ctx = this.ensureContext();
    } catch {
      useAetherStore
        .getState()
        .setAudioToast("Web Audio API unavailable in this browser.");
      return;
    }

    if (!this.outputBus) return;
    this.stopOtherSources("drone");
    const store = useAetherStore.getState();
    this.drone.start(ctx, this.outputBus, store.activeMaterial, store.droneIntensity);
    this.setActiveMode("drone");
  }

  public stopDrone(): void {
    this.drone.stop();
    if (this.activeMode === "drone") {
      this.setActiveMode("idle");
    }
  }

  public toggleDrone(): void {
    if (this.activeMode === "drone") {
      this.stopDrone();
    } else {
      this.startDrone();
    }
  }

  public async startMic(): Promise<boolean> {
    if (this.disposed) return false;
    let ctx: AudioContext;
    try {
      ctx = this.ensureContext();
    } catch {
      useAetherStore
        .getState()
        .setAudioToast("Web Audio API unavailable in this browser.");
      return false;
    }

    if (!this.analyser) return false;
    this.stopOtherSources("mic");
    this.mic.setSensitivity(useAetherStore.getState().micSensitivity, ctx);

    const result = await this.mic.start(ctx, this.analyser);
    if (this.disposed) {
      this.mic.stop();
      return false;
    }

    if (!result.ok) {
      useAetherStore.getState().setAudioToast(result.message);
      this.setActiveMode("idle");
      return false;
    }

    this.setActiveMode("mic");
    return true;
  }

  public stopMic(): void {
    this.mic.stop();
    if (this.activeMode === "mic") {
      this.setActiveMode("idle");
    }
  }

  public async toggleMic(): Promise<void> {
    if (this.activeMode === "mic") {
      this.stopMic();
    } else {
      await this.startMic();
    }
  }

  public async loadAndPlayFile(file: File): Promise<boolean> {
    if (this.disposed) return false;
    let ctx: AudioContext;
    try {
      ctx = this.ensureContext();
    } catch {
      useAetherStore
        .getState()
        .setAudioToast("Web Audio API unavailable in this browser.");
      return false;
    }

    if (!this.outputBus) return false;
    this.stopOtherSources("file");

    const result = await this.filePlayer.loadFile(
      file,
      ctx,
      this.outputBus,
      (fileState) => {
        if (!this.disposed) {
          useAetherStore.getState().setFileState(fileState);
        }
      },
    );

    if (this.disposed) return false;

    if (!result.ok) {
      useAetherStore.getState().setAudioToast(result.message);
      if (!this.filePlayer.hasTrack()) {
        this.setActiveMode("idle");
        return false;
      }
    }

    useAetherStore.getState().setAudioSheetTab("file");
    this.setActiveMode("file");
    return true;
  }

  public async toggleFilePlay(): Promise<void> {
    if (this.disposed || !this.filePlayer.hasTrack()) return;
    let ctx: AudioContext;
    try {
      ctx = this.ensureContext();
    } catch {
      return;
    }
    if (!this.outputBus) return;

    if (this.activeMode !== "file") {
      this.stopOtherSources("file");
      const started = await this.filePlayer.play(this.outputBus);
      if (started) {
        this.setActiveMode("file");
      }
      return;
    }

    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    await this.filePlayer.togglePlay(this.outputBus);
  }

  public seekFile(seconds: number): void {
    this.filePlayer.seek(seconds);
  }

  public setFileLoop(loop: boolean): void {
    this.filePlayer.setLoop(loop);
  }

  public setMuted(muted: boolean): void {
    useAetherStore.getState().setMuted(muted);
    this.applyMasterGain();
  }

  public toggleMuted(): void {
    const next = !useAetherStore.getState().muted;
    this.setMuted(next);
  }

  public setMasterVolume(volume: number): void {
    const clamped = clampMasterVolume(volume);
    useAetherStore.getState().setMasterVolume(clamped);
    this.applyMasterGain();
  }

  public setMicSensitivity(sensitivity: number): void {
    const clamped = clampMicSensitivity(sensitivity);
    useAetherStore.getState().setMicSensitivity(clamped);
    this.mic.setSensitivity(clamped, this.ctx);
  }

  public setDroneIntensity(intensity: DroneIntensity): void {
    useAetherStore.getState().setDroneIntensity(intensity);
  }

  public stopAll(): void {
    this.mic.stop();
    this.drone.stop();
    this.filePlayer.disconnect();
    this.setActiveMode("idle");
  }

  /**
   * Zero-allocation per-frame FFT sampling hook called inside `AetherEngine.tick`.
   */
  public sampleInto(
    dt: number,
    reactivityGain: number,
    out: AudioFeatures,
  ): AudioFeatures {
    const analyzer = this.fftAnalyzer;
    if (!analyzer) {
      out.bass = 0;
      out.mid = 0;
      out.treble = 0;
      out.pulse = 0;
      out.energy = 0;
      out.peakHz = 0;
      out.rms = 0;
      return out;
    }

    const shouldSample =
      this.activeMode === "mic" ||
      this.activeMode === "drone" ||
      (this.activeMode === "file" && this.filePlayer.isPlaying());

    if (shouldSample) {
      return analyzer.sampleInto(dt, reactivityGain, out);
    }

    return analyzer.decayInto(dt, out);
  }

  /**
   * Zero-allocation bidirectional magnetic drone modulation hook.
   */
  public modulateDrone(
    dipoleStrength: number,
    dipoleSpeed: number,
    materialId: MaterialId,
    intensity: DroneIntensity,
  ): void {
    if (this.activeMode !== "drone") return;
    this.drone.updateModulation(dipoleStrength, dipoleSpeed, materialId, intensity);
  }

  private applyMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const { muted, masterVolume } = useAetherStore.getState();
    const target = muted ? 0 : masterVolume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.025);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.mic.stop();
    this.drone.dispose();
    this.filePlayer.dispose();

    try {
      this.outputBus?.disconnect();
      this.limiter?.disconnect();
      this.masterGain?.disconnect();
      this.analyser?.disconnect();
    } catch {
      // Ignore already-disconnected nodes during disposal
    }

    this.outputBus = null;
    this.limiter = null;
    this.masterGain = null;
    this.analyser = null;
    this.fftAnalyzer = null;

    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }

    this.activeMode = "idle";
    const store = useAetherStore.getState();
    store.setAudioMode("idle");
    store.setFileState(INITIAL_FILE_STATE);
  }
}
