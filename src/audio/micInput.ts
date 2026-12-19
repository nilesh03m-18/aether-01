import { clampMicSensitivity } from "./fftMath";

export type MicStartResult =
  | { ok: true }
  | {
      ok: false;
      code:
        | "INSECURE_CONTEXT"
        | "UNSUPPORTED"
        | "PERMISSION_DENIED"
        | "NOT_FOUND"
        | "IN_USE"
        | "UNKNOWN";
      message: string;
    };

/**
 * Feedback-safe live microphone input.
 *
 * CRITICAL: Routes `MediaStreamAudioSourceNode -> micGain -> AnalyserNode` ONLY.
 * Never connects microphone audio to `audioContext.destination`.
 */
export class MicInput {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private micGain: GainNode | null = null;
  private sensitivity = 1.2;

  public async start(
    ctx: AudioContext,
    analyser: AnalyserNode,
  ): Promise<MicStartResult> {
    this.stop();

    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return {
        ok: false,
        code: "UNSUPPORTED",
        message: "Microphone capture requires a browser environment.",
      };
    }

    if (!window.isSecureContext) {
      return {
        ok: false,
        code: "INSECURE_CONTEXT",
        message: "Microphone requires HTTPS or localhost.",
      };
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return {
        ok: false,
        code: "UNSUPPORTED",
        message: "Microphone API unavailable in this browser.",
      };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        return {
          ok: false,
          code: "PERMISSION_DENIED",
          message: "Microphone permission denied.",
        };
      }
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        return {
          ok: false,
          code: "NOT_FOUND",
          message: "No microphone device detected.",
        };
      }
      if (name === "NotReadableError" || name === "TrackStartError") {
        return {
          ok: false,
          code: "IN_USE",
          message: "Microphone is busy in another app.",
        };
      }
      return {
        ok: false,
        code: "UNKNOWN",
        message: "Could not access microphone input.",
      };
    }

    const source = ctx.createMediaStreamSource(stream);
    const micGain = ctx.createGain();
    micGain.gain.setValueAtTime(this.sensitivity, ctx.currentTime);

    // Strictly connect ONLY to the analyser (never to ctx.destination)
    source.connect(micGain);
    micGain.connect(analyser);

    this.stream = stream;
    this.source = source;
    this.micGain = micGain;

    return { ok: true };
  }

  public setSensitivity(gain: number, ctx: AudioContext | null): void {
    this.sensitivity = clampMicSensitivity(gain);
    if (this.micGain && ctx) {
      this.micGain.gain.setTargetAtTime(this.sensitivity, ctx.currentTime, 0.04);
    }
  }

  public isActive(): boolean {
    return this.stream !== null;
  }

  public stop(): void {
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // Ignore already-disconnected nodes during teardown
      }
      this.source = null;
    }

    if (this.micGain) {
      try {
        this.micGain.disconnect();
      } catch {
        // Ignore already-disconnected nodes during teardown
      }
      this.micGain = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }
}
