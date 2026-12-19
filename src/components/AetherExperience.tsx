"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { AetherAudioEngine } from "@/audio/audioEngine";
import { AetherHud } from "@/components/AetherHud";
import { MATERIAL_ORDER } from "@/scene/materialPresets";
import { useAetherStore } from "@/store/useAetherStore";

export function AetherExperience() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioEngineRef = useRef<AetherAudioEngine | null>(null);
  const dragDepthRef = useRef(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const getAudioEngine = useCallback((): AetherAudioEngine => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new AetherAudioEngine();
    }
    return audioEngineRef.current;
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const audioEngine = getAudioEngine();
    let cancelled = false;
    let instance: { dispose: () => void } | null = null;

    // Dynamically import vanilla three/webgpu engine strictly on the client
    void import("@/scene/AetherEngine").then(async ({ AetherEngine }) => {
      if (cancelled) return;
      const engine = new AetherEngine(container, audioEngine);
      instance = engine;
      try {
        await engine.init();
      } catch (err) {
        if (!cancelled) {
          console.error("AETHER // 01 renderer initialization failed:", err);
        }
      }
    });

    return () => {
      cancelled = true;
      instance?.dispose();
      instance = null;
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

      if (event.key === "?") {
        store.toggleHelp();
        return;
      }

      if (event.key === "Escape") {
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

      <AetherHud getAudioEngine={getAudioEngine} />
    </main>
  );
}
