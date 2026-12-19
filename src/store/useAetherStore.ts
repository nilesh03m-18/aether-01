import { create } from "zustand";
import {
  clampMasterVolume,
  clampMicSensitivity,
  clampReactivityGain,
} from "@/audio/fftMath";
import type { GlbExportScope } from "@/scene/glbExporter";
import type { MaterialId } from "@/scene/materialPresets";
import type { QualityMode, QualityTier } from "@/scene/qualityScaler";
import type { WallpaperStyle } from "@/scene/wallpaperExporter";

export type RenderBackend = "initializing" | "webgpu" | "webgl2";
export type AudioMode = "idle" | "drone" | "file" | "mic";
export type AudioSheetTab = "drone" | "file" | "mic";
export type DroneIntensity = "ambient" | "surge";
export type RendererErrorReason = "unsupported" | "context-lost" | "init-failed";

export interface RendererErrorState {
  reason: RendererErrorReason;
  title: string;
  message: string;
}

export interface TelemetrySnapshot {
  dipoleTesla: number;
  peakHz: number;
  fps: number;
  dpr: number;
}

export interface FilePlayerUiState {
  trackName: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  loop: boolean;
}

export interface FrozenAudioSnapshot {
  time: number;
  bass: number;
  mid: number;
  treble: number;
  pulse: number;
  energy: number;
}

export interface AetherState {
  activeMaterial: MaterialId;
  frozen: boolean;
  backend: RenderBackend;
  audioMode: AudioMode;
  audioSheetOpen: boolean;
  audioSheetTab: AudioSheetTab;
  muted: boolean;
  masterVolume: number;
  reactivityGain: number;
  micSensitivity: number;
  droneIntensity: DroneIntensity;
  fileState: FilePlayerUiState;
  audioToast: string | null;
  frozenAudioSnapshot: FrozenAudioSnapshot | null;
  exportSheetOpen: boolean;
  glbScope: GlbExportScope;
  wallpaperStyle: WallpaperStyle;
  isExportingGlb: boolean;
  isExportingWallpaper: boolean;
  qualityMode: QualityMode;
  qualityTier: QualityTier;
  rendererError: RendererErrorState | null;
  helpOpen: boolean;
  telemetry: TelemetrySnapshot;
  cameraResetToken: number;

  setMaterial: (material: MaterialId) => void;
  toggleFrozen: () => void;
  setFrozen: (frozen: boolean) => void;
  setBackend: (backend: RenderBackend) => void;
  setAudioMode: (mode: AudioMode) => void;
  setAudioSheetOpen: (open: boolean) => void;
  toggleAudioSheet: () => void;
  setAudioSheetTab: (tab: AudioSheetTab) => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setMasterVolume: (volume: number) => void;
  setReactivityGain: (gain: number) => void;
  setMicSensitivity: (sensitivity: number) => void;
  setDroneIntensity: (intensity: DroneIntensity) => void;
  setFileState: (partial: Partial<FilePlayerUiState>) => void;
  setAudioToast: (message: string | null) => void;
  setFrozenAudioSnapshot: (snapshot: FrozenAudioSnapshot | null) => void;
  setExportSheetOpen: (open: boolean) => void;
  toggleExportSheet: () => void;
  setGlbScope: (scope: GlbExportScope) => void;
  setWallpaperStyle: (style: WallpaperStyle) => void;
  setIsExportingGlb: (exporting: boolean) => void;
  setIsExportingWallpaper: (exporting: boolean) => void;
  setQualityMode: (mode: QualityMode) => void;
  setQualityTier: (tier: QualityTier) => void;
  setRendererError: (error: RendererErrorState | null) => void;
  toggleHelp: () => void;
  setHelpOpen: (open: boolean) => void;
  setTelemetry: (telemetry: TelemetrySnapshot) => void;
  requestCameraReset: () => void;
}

export const INITIAL_FILE_STATE: FilePlayerUiState = {
  trackName: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  loop: true,
};

export const useAetherStore = create<AetherState>((set) => ({
  activeMaterial: "obsidian",
  frozen: false,
  backend: "initializing",
  audioMode: "idle",
  audioSheetOpen: false,
  audioSheetTab: "drone",
  muted: false,
  masterVolume: 0.78,
  reactivityGain: 1.0,
  micSensitivity: 1.2,
  droneIntensity: "ambient",
  fileState: { ...INITIAL_FILE_STATE },
  audioToast: null,
  frozenAudioSnapshot: null,
  exportSheetOpen: false,
  glbScope: "core",
  wallpaperStyle: "clean",
  isExportingGlb: false,
  isExportingWallpaper: false,
  qualityMode: "AUTO",
  qualityTier: "HIGH",
  rendererError: null,
  helpOpen: false,
  telemetry: {
    dipoleTesla: 0.42,
    peakHz: 0,
    fps: 60,
    dpr: 2.0,
  },
  cameraResetToken: 0,

  setMaterial: (activeMaterial) => set({ activeMaterial }),
  toggleFrozen: () => set((state) => ({ frozen: !state.frozen })),
  setFrozen: (frozen) => set({ frozen }),
  setBackend: (backend) => set({ backend }),
  setAudioMode: (audioMode) => set({ audioMode }),
  setAudioSheetOpen: (audioSheetOpen) =>
    set(
      audioSheetOpen
        ? { audioSheetOpen: true, exportSheetOpen: false }
        : { audioSheetOpen: false },
    ),
  toggleAudioSheet: () =>
    set((state) => {
      const next = !state.audioSheetOpen;
      return next
        ? { audioSheetOpen: true, exportSheetOpen: false }
        : { audioSheetOpen: false };
    }),
  setAudioSheetTab: (audioSheetTab) => set({ audioSheetTab }),
  setMuted: (muted) => set({ muted }),
  toggleMuted: () => set((state) => ({ muted: !state.muted })),
  setMasterVolume: (volume) =>
    set({ masterVolume: clampMasterVolume(volume) }),
  setReactivityGain: (gain) =>
    set({ reactivityGain: clampReactivityGain(gain) }),
  setMicSensitivity: (sensitivity) =>
    set({ micSensitivity: clampMicSensitivity(sensitivity) }),
  setDroneIntensity: (droneIntensity) => set({ droneIntensity }),
  setFileState: (partial) =>
    set((state) => ({ fileState: { ...state.fileState, ...partial } })),
  setAudioToast: (audioToast) => set({ audioToast }),
  setFrozenAudioSnapshot: (frozenAudioSnapshot) => set({ frozenAudioSnapshot }),
  setExportSheetOpen: (exportSheetOpen) =>
    set(
      exportSheetOpen
        ? { exportSheetOpen: true, audioSheetOpen: false }
        : { exportSheetOpen: false },
    ),
  toggleExportSheet: () =>
    set((state) => {
      const next = !state.exportSheetOpen;
      return next
        ? { exportSheetOpen: true, audioSheetOpen: false }
        : { exportSheetOpen: false };
    }),
  setGlbScope: (glbScope) => set({ glbScope }),
  setWallpaperStyle: (wallpaperStyle) => set({ wallpaperStyle }),
  setIsExportingGlb: (isExportingGlb) => set({ isExportingGlb }),
  setIsExportingWallpaper: (isExportingWallpaper) => set({ isExportingWallpaper }),
  setQualityMode: (qualityMode) => set({ qualityMode }),
  setQualityTier: (qualityTier) => set({ qualityTier }),
  setRendererError: (rendererError) => set({ rendererError }),
  toggleHelp: () => set((state) => ({ helpOpen: !state.helpOpen })),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setTelemetry: (telemetry) => set({ telemetry }),
  requestCameraReset: () =>
    set((state) => ({ cameraResetToken: state.cameraResetToken + 1 })),
}));
