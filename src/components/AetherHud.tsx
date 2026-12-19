"use client";

import {
  useEffect,
  useRef,
  type ChangeEvent,
  type CSSProperties,
} from "react";
import {
  Box,
  Download,
  Gauge,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mic,
  Pause,
  Play,
  Repeat,
  Upload,
  Volume2,
  VolumeX,
  Waves,
  X,
} from "lucide-react";
import type { AetherAudioEngine } from "@/audio/audioEngine";
import { GALLERY_PRESETS, buildPresetShareUrl } from "@/lib/presetCodec";
import type { AetherEngine } from "@/scene/AetherEngine";
import {
  MATERIAL_ORDER,
  MATERIAL_PRESETS,
} from "@/scene/materialPresets";
import {
  DEFAULT_WALLPAPER_HEIGHT,
  DEFAULT_WALLPAPER_WIDTH,
  compositeWallpaperCanvas,
  exportWallpaperCanvasToPng,
  formatWallpaperFilename,
} from "@/scene/wallpaperExporter";
import {
  useAetherStore,
  type AudioSheetTab,
} from "@/store/useAetherStore";

interface AetherHudProps {
  getAudioEngine: () => AetherAudioEngine;
  getSceneEngine: () => AetherEngine | null;
}

const AUDIO_TABS: ReadonlyArray<{ id: AudioSheetTab; label: string }> = [
  { id: "drone", label: "Drone" },
  { id: "file", label: "File" },
  { id: "mic", label: "Mic" },
];

const SHORTCUTS: ReadonlyArray<{ action: string; binding: string }> = [
  { action: "Magnet", binding: "MOVE" },
  { action: "Orbit", binding: "DRAG" },
  { action: "Zoom", binding: "SCROLL" },
  { action: "Material", binding: "1–4" },
  { action: "Magnetic Drone", binding: "D" },
  { action: "Mute Audio", binding: "M" },
  { action: "Drop Audio", binding: "DRAG FILE" },
  { action: "Freeze", binding: "SPACE" },
  { action: "Export Sheet", binding: "E" },
  { action: "Copy Share Link", binding: "S" },
  { action: "Reset View", binding: "R / DBL-CLICK" },
];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function AetherHud({ getAudioEngine, getSceneEngine }: AetherHudProps) {
  const activeMaterial = useAetherStore((s) => s.activeMaterial);
  const frozen = useAetherStore((s) => s.frozen);
  const backend = useAetherStore((s) => s.backend);
  const audioMode = useAetherStore((s) => s.audioMode);
  const audioSheetOpen = useAetherStore((s) => s.audioSheetOpen);
  const audioSheetTab = useAetherStore((s) => s.audioSheetTab);
  const muted = useAetherStore((s) => s.muted);
  const masterVolume = useAetherStore((s) => s.masterVolume);
  const reactivityGain = useAetherStore((s) => s.reactivityGain);
  const micSensitivity = useAetherStore((s) => s.micSensitivity);
  const droneIntensity = useAetherStore((s) => s.droneIntensity);
  const fileState = useAetherStore((s) => s.fileState);
  const audioToast = useAetherStore((s) => s.audioToast);
  const exportSheetOpen = useAetherStore((s) => s.exportSheetOpen);
  const glbScope = useAetherStore((s) => s.glbScope);
  const wallpaperStyle = useAetherStore((s) => s.wallpaperStyle);
  const isExportingGlb = useAetherStore((s) => s.isExportingGlb);
  const isExportingWallpaper = useAetherStore((s) => s.isExportingWallpaper);
  const qualityMode = useAetherStore((s) => s.qualityMode);
  const qualityTier = useAetherStore((s) => s.qualityTier);
  const helpOpen = useAetherStore((s) => s.helpOpen);
  const telemetry = useAetherStore((s) => s.telemetry);

  const setMaterial = useAetherStore((s) => s.setMaterial);
  const setFrozen = useAetherStore((s) => s.setFrozen);
  const setAudioSheetOpen = useAetherStore((s) => s.setAudioSheetOpen);
  const toggleAudioSheet = useAetherStore((s) => s.toggleAudioSheet);
  const setAudioSheetTab = useAetherStore((s) => s.setAudioSheetTab);
  const setReactivityGain = useAetherStore((s) => s.setReactivityGain);
  const setAudioToast = useAetherStore((s) => s.setAudioToast);
  const setExportSheetOpen = useAetherStore((s) => s.setExportSheetOpen);
  const toggleExportSheet = useAetherStore((s) => s.toggleExportSheet);
  const setGlbScope = useAetherStore((s) => s.setGlbScope);
  const setWallpaperStyle = useAetherStore((s) => s.setWallpaperStyle);
  const setIsExportingGlb = useAetherStore((s) => s.setIsExportingGlb);
  const setIsExportingWallpaper = useAetherStore((s) => s.setIsExportingWallpaper);
  const setQualityMode = useAetherStore((s) => s.setQualityMode);
  const toggleHelp = useAetherStore((s) => s.toggleHelp);
  const setHelpOpen = useAetherStore((s) => s.setHelpOpen);

  const topRightClusterRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Dismiss Audio / Export Sheet on click outside the top-right cluster
  useEffect(() => {
    if (!audioSheetOpen && !exportSheetOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const cluster = topRightClusterRef.current;
      if (cluster && !cluster.contains(e.target as Node)) {
        if (audioSheetOpen) setAudioSheetOpen(false);
        if (exportSheetOpen) setExportSheetOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [audioSheetOpen, exportSheetOpen, setAudioSheetOpen, setExportSheetOpen]);

  // Auto-dismiss calm micro-toast after 4.5s
  useEffect(() => {
    if (!audioToast) return;
    const timer = window.setTimeout(() => {
      setAudioToast(null);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [audioToast, setAudioToast]);

  const activePreset = MATERIAL_PRESETS[activeMaterial];
  const activeIndex = MATERIAL_ORDER.indexOf(activeMaterial);
  const activeTabIndex = AUDIO_TABS.findIndex((t) => t.id === audioSheetTab);

  const glassThemeVars = {
    "--glass-rim": activePreset.hudRim.borderColor,
    "--glass-glow": activePreset.hudRim.glowColor,
    "--glass-lens": activePreset.hudRim.lensTint,
  } as CSSProperties;

  const backendLabel =
    backend === "webgpu"
      ? "WebGPU"
      : backend === "webgl2"
        ? "WebGL2"
        : "Init";

  const statusDotColor =
    backend === "webgpu"
      ? "#7DD3FC"
      : backend === "webgl2"
        ? "#A7F3D0"
        : "rgba(226, 232, 240, 0.55)";

  const statusDotGlow =
    backend === "webgpu"
      ? "0 0 10px rgba(125, 211, 252, 0.85)"
      : backend === "webgl2"
        ? "0 0 10px rgba(167, 243, 208, 0.78)"
        : "none";

  const audioButtonActive =
    audioMode === "drone" || audioMode === "file" || audioSheetOpen;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void getAudioEngine().loadAndPlayFile(file);
  };

  const handleFreezeCtaClick = () => {
    if (!frozen) {
      setFrozen(true);
      setExportSheetOpen(true);
    } else {
      toggleExportSheet();
    }
  };

  const handleExportGlb = async () => {
    const engine = getSceneEngine();
    if (!engine || isExportingGlb) return;
    setIsExportingGlb(true);
    try {
      // Yield one frame so the Baking spinner renders smoothly before CPU work
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const snapshot = engine.getSculptureSnapshot();
      const innerTilt = engine.getRingInnerTilt();
      // Dynamic import keeps three/webgpu strictly client-side lazy
      const { exportSculptureGlb, downloadGlbResult } = await import(
        "@/scene/glbExporter"
      );
      const result = await exportSculptureGlb(snapshot, {
        scope: glbScope,
        innerTilt,
      });
      downloadGlbResult(result);
      const trisK = (result.triangleCount / 1000).toFixed(1);
      const sizeMb = (result.byteLength / (1024 * 1024)).toFixed(1);
      setAudioToast(`EXPORTED · ${trisK}K TRIS · ${sizeMb} MB`);
    } catch (err) {
      console.error("AETHER // 01 GLB export failed:", err);
      setAudioToast("GLB EXPORT FAILED");
    } finally {
      setIsExportingGlb(false);
    }
  };

  const handleExportWallpaper = async () => {
    const engine = getSceneEngine();
    if (!engine || isExportingWallpaper) return;
    setIsExportingWallpaper(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const snapshot = engine.getSculptureSnapshot();
      const captured = await engine.captureHighResFrame({
        width: DEFAULT_WALLPAPER_WIDTH,
        height: DEFAULT_WALLPAPER_HEIGHT,
      });
      const composited = compositeWallpaperCanvas(
        captured.canvas,
        snapshot,
        wallpaperStyle,
      );
      const filename = formatWallpaperFilename(snapshot.material);
      await exportWallpaperCanvasToPng(composited, filename);
      setAudioToast(`SAVED · ${captured.width}×${captured.height} PNG`);
    } catch (err) {
      console.error("AETHER // 01 wallpaper capture failed:", err);
      setAudioToast("WALLPAPER CAPTURE FAILED");
    } finally {
      setIsExportingWallpaper(false);
    }
  };

  const handleCopyShareLink = () => {
    const engine = getSceneEngine();
    if (!engine) return;
    const snapshot = engine.getSculptureSnapshot();
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const shareUrl = buildPresetShareUrl(baseUrl, snapshot);
    try {
      window.history.replaceState(null, "", shareUrl);
    } catch {
      // Ignore restricted history state contexts
    }
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shareUrl).then(
        () => setAudioToast("SCULPTURE LINK COPIED"),
        () => setAudioToast("SCULPTURE LINK COPIED"),
      );
    } else {
      setAudioToast("SCULPTURE LINK COPIED");
    }
  };

  const peakLabel =
    telemetry.peakHz > 0 ? `PEAK ${telemetry.peakHz} HZ` : "PEAK — HZ";

  return (
    <div
      style={glassThemeVars}
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {/* Hidden local file input for Audio sheet picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a"
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Top-Left Floating Pill: Identity & Live Backend */}
      <div className="pointer-events-auto absolute top-5 left-5">
        <div className="liquid-glass flex items-center gap-3 rounded-full px-4 py-2">
          <span className="relative z-10 text-[12px] font-medium tracking-[0.14em] text-white/92">
            AETHER 01
          </span>
          <span
            aria-hidden="true"
            className="relative z-10 h-3 w-px bg-white/[0.16]"
          />
          <span className="relative z-10 flex items-center gap-2 text-[11px] font-medium tracking-[0.04em] text-white/70">
            <span
              className="h-2 w-2 rounded-full transition-colors duration-300"
              style={{
                backgroundColor: statusDotColor,
                boxShadow: statusDotGlow,
              }}
            />
            <span>{backendLabel}</span>
          </span>
        </div>
      </div>

      {/* Top-Right Floating Cluster: Mic + Audio Sheet + Freeze CTA */}
      <div
        ref={topRightClusterRef}
        className="pointer-events-auto absolute top-5 right-5 flex flex-col items-end gap-2.5"
      >
        <div className="liquid-glass flex items-center gap-1.5 rounded-full p-1.5">
          <button
            type="button"
            onClick={() => void getAudioEngine().toggleMic()}
            aria-pressed={audioMode === "mic"}
            title="Toggle live microphone FFT input (feedback-safe)"
            className={`relative z-10 flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium tracking-[0.01em] transition-all duration-200 ${
              audioMode === "mic"
                ? "border-sky-200/45 bg-sky-200/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)]"
                : "border-white/[0.08] bg-white/[0.04] text-white/78 hover:border-white/[0.18] hover:bg-white/[0.10] hover:text-white"
            }`}
          >
            {audioMode === "mic" ? (
              <span
                className="aether-pulse-dot h-1.5 w-1.5 rounded-full bg-sky-300"
                style={{ boxShadow: "0 0 8px rgba(125, 211, 252, 0.9)" }}
              />
            ) : (
              <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>Mic</span>
          </button>

          <button
            type="button"
            onClick={toggleAudioSheet}
            aria-expanded={audioSheetOpen}
            title="Open Audio controls (Drone / File / Mic)"
            className={`relative z-10 flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium tracking-[0.01em] transition-all duration-200 ${
              audioButtonActive
                ? "border-sky-200/40 bg-white/[0.15] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                : "border-white/[0.08] bg-white/[0.04] text-white/78 hover:border-white/[0.18] hover:bg-white/[0.10] hover:text-white"
            }`}
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-white/62" strokeWidth={1.75} />
            ) : (
              <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>Audio</span>
            {(audioMode === "drone" || audioMode === "file") && (
              <span
                className="aether-pulse-dot h-1.5 w-1.5 rounded-full bg-sky-300"
                style={{ boxShadow: "0 0 8px rgba(125, 211, 252, 0.9)" }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={toggleExportSheet}
            aria-label="Open export sheet"
            aria-expanded={exportSheetOpen}
            title="Export & Share (E)"
            className={`relative z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-all duration-200 ${
              exportSheetOpen
                ? "border-sky-200/45 bg-sky-200/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)]"
                : "border-white/[0.08] bg-white/[0.04] text-white/78 hover:border-white/[0.18] hover:bg-white/[0.10] hover:text-white"
            }`}
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={handleFreezeCtaClick}
            aria-pressed={frozen}
            className={`liquid-glass-cta relative z-10 ml-0.5 flex h-8 cursor-pointer items-center rounded-full px-4 text-[12px] font-medium tracking-[0.01em] ${
              frozen ? "liquid-glass-cta-frozen text-sky-50" : "text-white/95"
            }`}
          >
            {frozen ? "Frozen" : "Freeze Sculpture"}
          </button>
        </div>

        {/* Calm micro-toast for permissions or unsupported file notices */}
        {audioToast && (
          <div
            role="status"
            aria-live="polite"
            className="liquid-glass flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-medium text-sky-100/90"
          >
            <span className="relative z-10">{audioToast}</span>
            <button
              type="button"
              onClick={() => setAudioToast(null)}
              aria-label="Dismiss notification"
              className="relative z-10 cursor-pointer text-white/50 transition hover:text-white"
            >
              <X className="h-3 w-3" strokeWidth={2} />
            </button>
          </div>
        )}

        {/* Floating Liquid Glass Audio Sheet */}
        {audioSheetOpen && (
          <div
            role="dialog"
            aria-label="Audio reactivity controls"
            className="liquid-glass w-[296px] rounded-2xl p-3.5"
          >
            {/* Segmented Source Tabs */}
            <div className="relative z-10 mb-3.5 grid grid-cols-3 rounded-full border border-white/[0.10] bg-white/[0.04] p-0.5">
              <div
                aria-hidden="true"
                className="liquid-glass-lens pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(33.333%-2px)] rounded-full"
                style={{
                  transform: `translateX(${Math.max(0, activeTabIndex) * 100}%)`,
                }}
              />
              {AUDIO_TABS.map((tab) => {
                const isActive = audioSheetTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAudioSheetTab(tab.id)}
                    className={`relative z-10 h-7 cursor-pointer rounded-full text-[11px] font-medium tracking-[0.02em] transition-colors ${
                      isActive ? "text-white" : "text-white/58 hover:text-white/88"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Body */}
            <div className="relative z-10 space-y-3">
              {audioSheetTab === "drone" && (
                <>
                  <button
                    type="button"
                    onClick={() => getAudioEngine().toggleDrone()}
                    aria-pressed={audioMode === "drone"}
                    className={`flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-full border text-[12px] font-medium transition-all ${
                      audioMode === "drone"
                        ? "border-sky-200/45 bg-sky-200/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)]"
                        : "border-white/[0.16] bg-white/[0.08] text-white/92 hover:bg-white/[0.14]"
                    }`}
                  >
                    <Waves className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>
                      {audioMode === "drone"
                        ? "Stop Drone"
                        : "Start Magnetic Drone"}
                    </span>
                  </button>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-white/62">Intensity</span>
                    <div className="flex items-center rounded-full border border-white/[0.10] bg-white/[0.04] p-0.5">
                      {(["ambient", "surge"] as const).map((level) => {
                        const active = droneIntensity === level;
                        return (
                          <button
                            key={level}
                            type="button"
                            onClick={() => getAudioEngine().setDroneIntensity(level)}
                            className={`h-6 cursor-pointer rounded-full px-3 text-[10px] font-medium tracking-[0.06em] uppercase transition-colors ${
                              active
                                ? "bg-white/[0.18] text-white"
                                : "text-white/55 hover:text-white/85"
                            }`}
                          >
                            {level}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <p className="text-[10px] leading-relaxed text-white/44">
                    Move cursor to bend field · 1–4 shifts timbre
                  </p>
                </>
              )}

              {audioSheetTab === "file" && (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/[0.16] bg-white/[0.08] px-3 text-[11px] font-medium text-white/92 transition hover:bg-white/[0.14]"
                    >
                      <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Choose Audio File</span>
                    </button>
                    <span className="text-[10px] text-white/42">or drop</span>
                  </div>

                  {fileState.trackName && (
                    <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-medium text-white/88">
                          {fileState.trackName}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              getAudioEngine().setFileLoop(!fileState.loop)
                            }
                            aria-pressed={fileState.loop}
                            aria-label="Toggle loop"
                            className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border transition ${
                              fileState.loop
                                ? "border-sky-200/40 bg-sky-200/[0.14] text-sky-100"
                                : "border-white/[0.08] bg-white/[0.04] text-white/50 hover:text-white/85"
                            }`}
                          >
                            <Repeat className="h-3 w-3" strokeWidth={1.8} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void getAudioEngine().toggleFilePlay()}
                            aria-label={fileState.isPlaying ? "Pause" : "Play"}
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/[0.20] bg-white/[0.14] text-white transition hover:bg-white/[0.22]"
                          >
                            {fileState.isPlaying ? (
                              <Pause className="h-3 w-3" strokeWidth={2} />
                            ) : (
                              <Play className="h-3 w-3 translate-x-px" strokeWidth={2} />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <input
                          type="range"
                          min={0}
                          max={fileState.duration > 0 ? fileState.duration : 1}
                          step={0.1}
                          value={Math.min(
                            fileState.currentTime,
                            fileState.duration > 0 ? fileState.duration : 1,
                          )}
                          onChange={(e) =>
                            getAudioEngine().seekFile(Number(e.target.value))
                          }
                          aria-label="Track playback position"
                          className="liquid-slider w-full"
                        />
                        <div className="flex justify-between font-mono text-[9px] tracking-[0.06em] text-white/48 tabular-nums">
                          <span>{formatTime(fileState.currentTime)}</span>
                          <span>{formatTime(fileState.duration)}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-white/58">Volume</span>
                      <span className="font-mono text-white/80 tabular-nums">
                        {Math.round(masterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={masterVolume}
                      onChange={(e) =>
                        getAudioEngine().setMasterVolume(Number(e.target.value))
                      }
                      aria-label="Master output volume"
                      className="liquid-slider w-full"
                    />
                  </div>
                </>
              )}

              {audioSheetTab === "mic" && (
                <>
                  <button
                    type="button"
                    onClick={() => void getAudioEngine().toggleMic()}
                    aria-pressed={audioMode === "mic"}
                    className={`flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-full border text-[12px] font-medium transition-all ${
                      audioMode === "mic"
                        ? "border-sky-200/45 bg-sky-200/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)]"
                        : "border-white/[0.16] bg-white/[0.08] text-white/92 hover:bg-white/[0.14]"
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>
                      {audioMode === "mic"
                        ? "Stop Microphone"
                        : "Enable Microphone"}
                    </span>
                  </button>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-white/58">Input Sensitivity</span>
                      <span className="font-mono text-white/80 tabular-nums">
                        {micSensitivity.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={3.0}
                      step={0.1}
                      value={micSensitivity}
                      onChange={(e) =>
                        getAudioEngine().setMicSensitivity(
                          Number(e.target.value),
                        )
                      }
                      aria-label="Microphone input sensitivity"
                      className="liquid-slider w-full"
                    />
                  </div>

                  <p className="text-[10px] leading-relaxed text-white/44">
                    Speaker monitor muted · FFT only
                  </p>
                </>
              )}
            </div>

            {/* Shared Footer: Reactivity Gain + Mute */}
            <div className="relative z-10 mt-3.5 flex items-center gap-3 border-t border-white/[0.08] pt-3">
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-white/58">Reactivity</span>
                  <span className="font-mono text-white/82 tabular-nums">
                    {reactivityGain.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={reactivityGain}
                  onChange={(e) => setReactivityGain(Number(e.target.value))}
                  aria-label="Audio reactivity gain"
                  className="liquid-slider w-full"
                />
              </div>

              <button
                type="button"
                onClick={() => getAudioEngine().toggleMuted()}
                aria-pressed={muted}
                aria-label={muted ? "Unmute speakers" : "Mute speakers"}
                title="Mute / Unmute speakers (M)"
                className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition ${
                  muted
                    ? "border-sky-200/40 bg-sky-200/[0.14] text-sky-100"
                    : "border-white/[0.12] bg-white/[0.05] text-white/75 hover:bg-white/[0.12] hover:text-white"
                }`}
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Floating Liquid Glass Export & Share Sheet */}
        {exportSheetOpen && (
          <div
            role="dialog"
            aria-label="Export and share sculpture"
            className="liquid-glass w-[312px] rounded-2xl p-3.5"
          >
            <div className="relative z-10 space-y-3.5">
              {/* Header */}
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold tracking-[0.16em] text-white/75 uppercase">
                  Export & Share
                </span>
                <button
                  type="button"
                  onClick={() => setExportSheetOpen(false)}
                  aria-label="Close export sheet"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] text-white/70 transition hover:bg-white/[0.12] hover:text-white"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              </div>

              {/* .GLB 3D Mesh Row */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/78">
                    <Box className="h-3.5 w-3.5 text-white/62" strokeWidth={1.75} />
                    <span>.GLB 3D Mesh</span>
                  </span>
                  <div className="flex items-center rounded-full border border-white/[0.10] bg-white/[0.04] p-0.5">
                    {(
                      [
                        { id: "core", label: "Core" },
                        { id: "core-ring", label: "Core + Ring" },
                      ] as const
                    ).map((opt) => {
                      const active = glbScope === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setGlbScope(opt.id)}
                          className={`h-5 cursor-pointer rounded-full px-2.5 text-[10px] font-medium tracking-[0.02em] transition-colors ${
                            active
                              ? "bg-white/[0.18] text-white"
                              : "text-white/55 hover:text-white/85"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleExportGlb()}
                  disabled={isExportingGlb}
                  className="liquid-glass-cta flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-[11px] font-medium tracking-[0.02em] text-white/95 disabled:cursor-wait disabled:opacity-70"
                >
                  {isExportingGlb ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.9} />
                      <span>Baking…</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Export .GLB</span>
                    </>
                  )}
                </button>
              </div>

              {/* 4K Wallpaper Row */}
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/78">
                    <ImageIcon className="h-3.5 w-3.5 text-white/62" strokeWidth={1.75} />
                    <span>4K Wallpaper</span>
                  </span>
                  <div className="flex items-center rounded-full border border-white/[0.10] bg-white/[0.04] p-0.5">
                    {(
                      [
                        { id: "clean", label: "Clean 4K" },
                        { id: "spec-card", label: "Spec Card" },
                      ] as const
                    ).map((opt) => {
                      const active = wallpaperStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setWallpaperStyle(opt.id)}
                          className={`h-5 cursor-pointer rounded-full px-2.5 text-[10px] font-medium tracking-[0.02em] transition-colors ${
                            active
                              ? "bg-white/[0.18] text-white"
                              : "text-white/55 hover:text-white/85"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleExportWallpaper()}
                  disabled={isExportingWallpaper}
                  className="flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/[0.16] bg-white/[0.08] text-[11px] font-medium tracking-[0.02em] text-white/92 transition hover:bg-white/[0.14] disabled:cursor-wait disabled:opacity-70"
                >
                  {isExportingWallpaper ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.9} />
                      <span>Capturing…</span>
                    </>
                  ) : (
                    <>
                      <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Export 4K PNG</span>
                    </>
                  )}
                </button>
              </div>

              {/* Share Preset Row */}
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/78">
                    <Link2 className="h-3.5 w-3.5 text-white/62" strokeWidth={1.75} />
                    <span>Share Preset</span>
                  </span>
                  <span className="font-mono text-[9px] tracking-[0.08em] text-white/42 uppercase">
                    ?s=v1
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/[0.16] bg-white/[0.06] text-[11px] font-medium tracking-[0.02em] text-white/90 transition hover:border-sky-200/35 hover:bg-sky-200/[0.10] hover:text-white"
                >
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Copy Sculpture Link</span>
                </button>

                {/* Compact 4-Preset Quick Strip */}
                <div className="grid grid-cols-4 gap-1 pt-0.5">
                  {GALLERY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.title}
                      onClick={() => {
                        getSceneEngine()?.applySculptureSnapshot(preset.snapshot, {
                          instantMaterial: false,
                        });
                      }}
                      className="h-6 cursor-pointer rounded-full border border-white/[0.10] bg-white/[0.04] px-1 text-[10px] font-medium tracking-[0.02em] text-white/68 transition hover:border-sky-200/35 hover:bg-white/[0.12] hover:text-white"
                    >
                      {preset.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Render Quality Row */}
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/78">
                    <Gauge className="h-3.5 w-3.5 text-white/62" strokeWidth={1.75} />
                    <span>Quality</span>
                  </span>
                  <span className="font-mono text-[9px] tracking-[0.10em] text-white/46 uppercase tabular-nums">
                    {qualityMode === "AUTO" ? `AUTO · ${qualityTier}` : qualityTier}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Render quality mode"
                  className="grid grid-cols-3 rounded-full border border-white/[0.10] bg-white/[0.04] p-0.5"
                >
                  {(
                    [
                      { id: "AUTO", label: "Auto" },
                      { id: "HIGH", label: "High" },
                      { id: "ECO", label: "Eco" },
                    ] as const
                  ).map((opt) => {
                    const active = qualityMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setQualityMode(opt.id)}
                        className={`h-6 cursor-pointer rounded-full text-[10px] font-medium tracking-[0.03em] transition-colors ${
                          active
                            ? "bg-white/[0.18] text-white"
                            : "text-white/55 hover:text-white/85"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Unfreeze Action (shown while frozen) */}
              {frozen && (
                <div className="border-t border-white/[0.08] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFrozen(false);
                      setExportSheetOpen(false);
                    }}
                    className="liquid-glass-cta-frozen flex h-8 w-full cursor-pointer items-center justify-between rounded-full px-3.5 text-[11px] font-medium tracking-[0.02em] text-sky-50 transition hover:brightness-110"
                  >
                    <span>Unfreeze Sculpture</span>
                    <span className="font-mono text-[9px] tracking-[0.10em] text-sky-100/70">
                      SPACE
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Center Floating Dock: Sliding Material Lens + Whisper Telemetry */}
      <div className="pointer-events-none absolute bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2.5">
        <div
          role="tablist"
          aria-label="Ferrofluid material presets"
          className="liquid-glass pointer-events-auto rounded-full p-1"
        >
          <div className="relative grid grid-cols-4 items-center">
            {/* Sliding convex glass lens highlight */}
            <div
              aria-hidden="true"
              className="liquid-glass-lens pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-full"
              style={{
                transform: `translateX(${activeIndex * 100}%)`,
              }}
            />

            {MATERIAL_ORDER.map((id, idx) => {
              const preset = MATERIAL_PRESETS[id];
              const isActive = id === activeMaterial;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => setMaterial(id)}
                  className={`relative z-10 flex h-8 w-[88px] cursor-pointer items-center justify-center rounded-full text-[12px] font-medium tracking-[0.01em] transition-colors duration-200 sm:w-[96px] ${
                    isActive
                      ? "text-white"
                      : "text-white/58 hover:text-white/88"
                  }`}
                >
                  <span>{preset.label}</span>
                  {idx < MATERIAL_ORDER.length - 1 &&
                    !isActive &&
                    idx + 1 !== activeIndex && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 h-3 w-px bg-white/[0.10]"
                      />
                    )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bare floating telemetry line (zero box/card behind it) */}
        <p className="font-mono text-[10px] tracking-[0.16em] text-white/46 uppercase tabular-nums">
          <span>DIPOLE {telemetry.dipoleTesla.toFixed(2)} T</span>
          <span className="mx-2 text-white/25">·</span>
          <span>{peakLabel}</span>
          <span className="mx-2 text-white/25">·</span>
          <span>{telemetry.fps} FPS</span>
          <span className="mx-2 text-white/25">·</span>
          <span>DPR {telemetry.dpr.toFixed(1)}</span>
          {frozen && (
            <>
              <span className="mx-2 text-white/25">·</span>
              <span className="text-sky-200/80">LOCKED</span>
            </>
          )}
        </p>
      </div>

      {/* Bottom-Right Floating Circle: Controls & Shortcuts Sheet */}
      <div className="pointer-events-auto absolute right-5 bottom-6 flex flex-col items-end gap-3">
        {helpOpen && (
          <div
            role="dialog"
            aria-label="Controls and keyboard shortcuts"
            className="liquid-glass w-64 rounded-2xl p-4"
          >
            <div className="relative z-10 mb-3 flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-[0.16em] text-white/75 uppercase">
                Controls
              </span>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close controls"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] text-white/70 transition hover:bg-white/[0.12] hover:text-white"
              >
                <X className="h-3 w-3" strokeWidth={2} />
              </button>
            </div>
            <ul className="relative z-10 space-y-1.5">
              {SHORTCUTS.map((item) => (
                <li
                  key={item.binding}
                  className="flex items-center justify-between text-[11px]"
                >
                  <span className="text-white/62">{item.action}</span>
                  <span className="font-mono text-[10px] tracking-[0.08em] text-white/90 tabular-nums">
                    {item.binding}
                  </span>
                </li>
              ))}
            </ul>
            <p className="relative z-10 mt-3 border-t border-white/[0.08] pt-2 text-[10px] tracking-[0.06em] text-white/42">
              Press ESC to dismiss
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={toggleHelp}
          aria-expanded={helpOpen}
          aria-label="Toggle controls and shortcuts"
          className={`liquid-glass flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-transform duration-150 active:scale-95 ${
            helpOpen ? "text-white" : "text-white/76 hover:text-white"
          }`}
        >
          <HelpCircle className="relative z-10 h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
