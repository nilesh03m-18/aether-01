import type { FilePlayerUiState } from "@/store/useAetherStore";

export const ACCEPTED_AUDIO_EXTENSIONS = [
  ".mp3",
  ".wav",
  ".ogg",
  ".flac",
  ".m4a",
  ".aac",
  ".webm",
] as const;

export function isSupportedAudioFile(file: File): boolean {
  if (file.type && file.type.startsWith("audio/")) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return ACCEPTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function formatTrackTitle(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, "").trim();
  return withoutExt.length > 0 ? withoutExt : filename;
}

/**
 * Streaming local audio file player backed by `HTMLAudioElement` and a single
 * cached `MediaElementAudioSourceNode` to keep startup instant even on large
 * lossless WAV/FLAC tracks.
 */
export class FilePlayer {
  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private boundCtx: AudioContext | null = null;
  private connectedBus: GainNode | null = null;
  private objectUrl: string | null = null;
  private trackName: string | null = null;
  private loop = true;
  private lastEmitMs = 0;
  private onUpdate: ((state: FilePlayerUiState) => void) | null = null;

  private ensureElement(): HTMLAudioElement {
    if (this.audioEl) return this.audioEl;

    const el = new Audio();
    el.preload = "metadata";
    el.loop = this.loop;

    el.addEventListener("loadedmetadata", this.handleStateEvent);
    el.addEventListener("play", this.handleStateEvent);
    el.addEventListener("pause", this.handleStateEvent);
    el.addEventListener("ended", this.handleStateEvent);
    el.addEventListener("timeupdate", this.handleTimeUpdate);

    this.audioEl = el;
    return el;
  }

  private readonly emitState = (force = false): void => {
    if (!this.onUpdate) return;
    const now = performance.now();
    if (!force && now - this.lastEmitMs < 180) return;
    this.lastEmitMs = now;

    const el = this.audioEl;
    const duration =
      el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
    const currentTime =
      el && Number.isFinite(el.currentTime) && el.currentTime >= 0
        ? el.currentTime
        : 0;

    this.onUpdate({
      trackName: this.trackName,
      isPlaying: Boolean(el && !el.paused && !el.ended),
      currentTime,
      duration,
      loop: this.loop,
    });
  };

  private readonly handleStateEvent = (): void => {
    this.emitState(true);
  };

  private readonly handleTimeUpdate = (): void => {
    this.emitState(false);
  };

  public async loadFile(
    file: File,
    ctx: AudioContext,
    outputBus: GainNode,
    onUpdate: (state: FilePlayerUiState) => void,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    if (!isSupportedAudioFile(file)) {
      return {
        ok: false,
        message: "Unsupported format. Use MP3, WAV, OGG, FLAC, or M4A.",
      };
    }

    this.onUpdate = onUpdate;
    const el = this.ensureElement();

    if (!this.mediaSource || this.boundCtx !== ctx) {
      this.mediaSource = ctx.createMediaElementSource(el);
      this.boundCtx = ctx;
      this.connectedBus = null;
    }

    if (this.connectedBus !== outputBus) {
      if (this.connectedBus) {
        try {
          this.mediaSource.disconnect(this.connectedBus);
        } catch {
          // Ignore already-disconnected bus
        }
      }
      this.mediaSource.connect(outputBus);
      this.connectedBus = outputBus;
    }

    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }

    const nextUrl = URL.createObjectURL(file);
    this.objectUrl = nextUrl;
    this.trackName = formatTrackTitle(file.name);

    el.src = nextUrl;
    el.loop = this.loop;
    el.load();

    try {
      await el.play();
    } catch {
      this.emitState(true);
      return {
        ok: false,
        message: "Press play to start audio playback.",
      };
    }

    this.emitState(true);
    return { ok: true };
  }

  public async play(outputBus?: GainNode): Promise<boolean> {
    const el = this.audioEl;
    if (!el || !this.objectUrl) return false;
    if (outputBus && this.mediaSource && this.connectedBus !== outputBus) {
      this.mediaSource.connect(outputBus);
      this.connectedBus = outputBus;
    }
    try {
      await el.play();
      this.emitState(true);
      return true;
    } catch {
      return false;
    }
  }

  public pause(): void {
    if (!this.audioEl) return;
    this.audioEl.pause();
    this.emitState(true);
  }

  public async togglePlay(outputBus?: GainNode): Promise<boolean> {
    const el = this.audioEl;
    if (!el || !this.objectUrl) return false;
    if (el.paused || el.ended) {
      return this.play(outputBus);
    }
    this.pause();
    return false;
  }

  public seek(seconds: number): void {
    const el = this.audioEl;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const clamped = Math.max(0, Math.min(el.duration, seconds));
    el.currentTime = clamped;
    this.emitState(true);
  }

  public setLoop(loop: boolean): void {
    this.loop = loop;
    if (this.audioEl) {
      this.audioEl.loop = loop;
    }
    this.emitState(true);
  }

  public hasTrack(): boolean {
    return this.objectUrl !== null;
  }

  public isPlaying(): boolean {
    return Boolean(this.audioEl && !this.audioEl.paused && !this.audioEl.ended);
  }

  public disconnect(): void {
    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.mediaSource && this.connectedBus) {
      try {
        this.mediaSource.disconnect(this.connectedBus);
      } catch {
        // Ignore already-disconnected bus
      }
      this.connectedBus = null;
    }
    this.emitState(true);
  }

  public dispose(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.removeEventListener("loadedmetadata", this.handleStateEvent);
      this.audioEl.removeEventListener("play", this.handleStateEvent);
      this.audioEl.removeEventListener("pause", this.handleStateEvent);
      this.audioEl.removeEventListener("ended", this.handleStateEvent);
      this.audioEl.removeEventListener("timeupdate", this.handleTimeUpdate);
      this.audioEl.removeAttribute("src");
      this.audioEl.load();
      this.audioEl = null;
    }

    if (this.mediaSource) {
      try {
        this.mediaSource.disconnect();
      } catch {
        // Ignore already-disconnected node
      }
      this.mediaSource = null;
    }

    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }

    this.boundCtx = null;
    this.connectedBus = null;
    this.trackName = null;
    this.onUpdate = null;
  }
}
