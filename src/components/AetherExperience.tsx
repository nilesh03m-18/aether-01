"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, Upload } from "lucide-react";
import { AetherAudioEngine } from "@/audio/audioEngine";
import { AetherHud } from "@/components/AetherHud";
import {
  PRESET_QUERY_PARAM,
  buildPresetShareUrl,
  decodeSculpturePreset,
} from "@/lib/presetCodec";
import type { AetherEngine } from "@/scene/AetherEngine";
import { MATERIAL_ORDER } from "@/scene/materialPresets";
import { useAetherStore } from "@/store/useAetherStore";

export function AetherExperience() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioEngineRef = useRef<AetherAudioEngine | null>(null);
  const engineRef = useRef<AetherEngine | null>(null);
  const dragDepthRef = useRef(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const rendererError = useAetherStore((s) => s.rendererError);

  const getAudioEngine = useCallback((): AetherAudioEngine => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new AetherAudioEngine();
    }
    return audioEngineRef.current;
  }, []);

  const getSceneEngine = useCallback((): AetherEngine | null => {
    return engineRef.current;
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const audioEngine = getAudioEngine();
    let cancelled = false;
    let instance: AetherEngine | null = null;

    // Dynamically import vanilla three/webgpu engine strictly on the client
    void import("@/scene/AetherEngine").then(async ({ AetherEngine }) => {
      if (cancelled) return;
      const engine = new AetherEngine(container, audioEngine);
      instance = engine;
      engineRef.current = engine;
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const rendererParam = searchParams.get("renderer")?.toLowerCase();
        const forceWebGL =
          rendererParam === "webgl" || rendererParam === "webgl2";
        await engine.init({ forceWebGL });
        if (cancelled || useAetherStore.getState().rendererError) return;

        // Hydrate deterministic URL preset (?s=v1_...) when present
        const presetToken = searchParams.get(PRESET_QUERY_PARAM);
        if (presetToken !== null) {
          const decoded = decodeSculpturePreset(presetToken);
          if (decoded.ok) {
            engine.applySculptureSnapshot(decoded.snapshot, {
              instantMaterial: true,
            });
          } else {
            useAetherStore.getState().setAudioToast("INVALID PRESET LINK");
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.error("AETHER // 01 renderer initialization failed:", err);
          if (!useAetherStore.getState().rendererError) {
            useAetherStore.getState().setRendererError({
              reason: "init-failed",
              title: "Renderer Initialization Failed",
              message:
                "Unable to start the 3D WebGPU/WebGL2 engine in this browser window.",
            });
          }
        }
      }
    });

    return () => {
      cancelled = true;
      instance?.dispose();
      instance = null;
      engineRef.current = null;
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, [getAudioEngine]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const store = useAetherStore.getState();

      if (
        event.key === "1" ||
        event.key === "2" ||
        event.key === "3" ||
        event.key === "4"
      ) {
        const index = Number(event.key) - 1;
        const materialId = MATERIAL_ORDER[index];
        if (materialId) {
          store.setMaterial(materialId);
        }
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        store.toggleFrozen();
        return;
      }

      if (event.key === "r" || event.key === "R") {
        store.requestCameraReset();
        return;
      }

      if (event.key === "m" || event.key === "M") {
        getAudioEngine().toggleMuted();
        return;
      }

      if (event.key === "d" || event.key === "D") {
        getAudioEngine().toggleDrone();
        return;
      }

      if (event.key === "e" || event.key === "E") {
        store.toggleExportSheet();
        return;
      }

      if (event.key === "s" || event.key === "S") {
        const engine = engineRef.current;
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
            () => store.setAudioToast("SCULPTURE LINK COPIED"),
            () => store.setAudioToast("SCULPTURE LINK COPIED"),
          );
        } else {
          store.setAudioToast("SCULPTURE LINK COPIED");
        }
        return;
      }

      if (event.key === "?") {
        store.toggleHelp();
        return;
      }

      if (event.key === "Escape") {
        if (store.exportSheetOpen) {
          store.setExportSheetOpen(false);
        }
        if (store.audioSheetOpen) {
          store.setAudioSheetOpen(false);
        }
        if (store.helpOpen) {
          store.setHelpOpen(false);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [getAudioEngine]);

  // Global viewport drag-and-drop for audio files
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Boolean(e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files"));

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFile(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "copy";
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingFile(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);

      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      void getAudioEngine().loadAndPlayFile(file);
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);

    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [getAudioEngine]);

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#050608]">
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label="AETHER 01 interactive ferrofluid sculpture"
      />

      {/* Frosted Liquid Glass drop halo when dragging audio files over the canvas */}
      {isDraggingFile && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#050608]/45 backdrop-blur-md transition-opacity duration-200"
        >
          <div className="liquid-glass flex flex-col items-center gap-3 rounded-full border-sky-200/45 px-10 py-6 shadow-[0_0_60px_rgba(125,211,252,0.22)]">
            <Upload
              className="relative z-10 h-5 w-5 text-sky-200"
              strokeWidth={1.6}
            />
            <span className="relative z-10 text-[11px] font-medium tracking-[0.22em] text-white/95 uppercase">
              Drop Audio To Sculpt
            </span>
          </div>
        </div>
      )}

      <AetherHud
        getAudioEngine={getAudioEngine}
        getSceneEngine={getSceneEngine}
      />

      {/* Frosted Liquid Glass recovery overlay for unsupported GPU or context loss */}
      {rendererError && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="aether-renderer-error-title"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#050608]/88 p-6 backdrop-blur-xl"
        >
          <div className="liquid-glass w-full max-w-md rounded-3xl px-7 py-6 text-center">
            <div className="relative z-10 flex flex-col items-center gap-3.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.05] px-3 py-1 font-mono text-[10px] tracking-[0.16em] text-sky-200/85 uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-200/80" />
                AETHER // 01
              </span>
              <h2
                id="aether-renderer-error-title"
                className="text-[18px] font-medium tracking-[-0.01em] text-white/95"
              >
                {rendererError.title}
              </h2>
              <p className="text-[13px] leading-relaxed text-white/68">
                {rendererError.message}
              </p>
              <p className="font-mono text-[10px] tracking-[0.08em] text-white/44 uppercase">
                Ensure hardware acceleration is enabled or try WebGL2 mode
              </p>
              <div className="mt-1 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="liquid-glass-cta flex h-9 cursor-pointer items-center gap-2 rounded-full px-5 text-[12px] font-medium text-white/95"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Reload Studio</span>
                </button>
                {rendererError.reason !== "unsupported" && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextUrl = new URL(window.location.href);
                      nextUrl.searchParams.set("renderer", "webgl");
                      window.location.assign(nextUrl.toString());
                    }}
                    className="flex h-9 cursor-pointer items-center rounded-full border border-white/[0.16] bg-white/[0.06] px-4 text-[12px] font-medium text-white/82 transition hover:border-sky-200/35 hover:bg-white/[0.12] hover:text-white"
                  >
                    Try WebGL2
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
