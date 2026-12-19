import { create } from "zustand";
import type { MaterialId } from "@/scene/materialPresets";

export type RenderBackend = "initializing" | "webgpu" | "webgl2";
export type AudioMode = "idle" | "mic" | "file";

export interface TelemetrySnapshot {
  dipoleTesla: number;
  fps: number;
  dpr: number;
}

export interface AetherState {
  activeMaterial: MaterialId;
  frozen: boolean;
  backend: RenderBackend;
  audioMode: AudioMode;
  helpOpen: boolean;
  telemetry: TelemetrySnapshot;
  cameraResetToken: number;

  setMaterial: (material: MaterialId) => void;
  toggleFrozen: () => void;
  setFrozen: (frozen: boolean) => void;
  setBackend: (backend: RenderBackend) => void;
  setAudioMode: (mode: AudioMode) => void;
  toggleHelp: () => void;
  setHelpOpen: (open: boolean) => void;
  setTelemetry: (telemetry: TelemetrySnapshot) => void;
  requestCameraReset: () => void;
}

export const useAetherStore = create<AetherState>((set) => ({
  activeMaterial: "obsidian",
  frozen: false,
  backend: "initializing",
  audioMode: "idle",
  helpOpen: false,
  telemetry: {
    dipoleTesla: 0.42,
    fps: 60,
    dpr: 2.0,
  },
  cameraResetToken: 0,

  setMaterial: (activeMaterial) => set({ activeMaterial }),
  toggleFrozen: () => set((state) => ({ frozen: !state.frozen })),
  setFrozen: (frozen) => set({ frozen }),
  setBackend: (backend) => set({ backend }),
  setAudioMode: (audioMode) =>
    set((state) => ({
      audioMode: state.audioMode === audioMode ? "idle" : audioMode,
    })),
  toggleHelp: () => set((state) => ({ helpOpen: !state.helpOpen })),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setTelemetry: (telemetry) => set({ telemetry }),
  requestCameraReset: () =>
    set((state) => ({ cameraResetToken: state.cameraResetToken + 1 })),
}));
