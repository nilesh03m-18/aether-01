"use client";

import { useEffect, useRef } from "react";
import { AetherHud } from "@/components/AetherHud";
import { MATERIAL_ORDER } from "@/scene/materialPresets";
import { useAetherStore } from "@/store/useAetherStore";

export function AetherExperience() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let instance: { dispose: () => void } | null = null;

    // Dynamically import vanilla three/webgpu engine strictly on the client
    void import("@/scene/AetherEngine").then(async ({ AetherEngine }) => {
      if (cancelled) return;
      const engine = new AetherEngine(container);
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
    };
  }, []);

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

      if (event.key === "1" || event.key === "2" || event.key === "3" || event.key === "4") {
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

      if (event.key === "?") {
        store.toggleHelp();
        return;
      }

      if (event.key === "Escape" && store.helpOpen) {
        store.setHelpOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#050608]">
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label="AETHER 01 interactive ferrofluid sculpture"
      />
      <AetherHud />
    </main>
  );
}
