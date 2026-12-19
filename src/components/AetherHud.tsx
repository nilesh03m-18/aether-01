"use client";

import type { CSSProperties } from "react";
import { HelpCircle, Mic, Volume2, X } from "lucide-react";
import {
  MATERIAL_ORDER,
  MATERIAL_PRESETS,
} from "@/scene/materialPresets";
import { useAetherStore } from "@/store/useAetherStore";

const SHORTCUTS: ReadonlyArray<{ action: string; binding: string }> = [
  { action: "Magnet", binding: "MOVE" },
  { action: "Orbit", binding: "DRAG" },
  { action: "Zoom", binding: "SCROLL" },
  { action: "Material", binding: "1–4" },
  { action: "Freeze", binding: "SPACE" },
  { action: "Reset View", binding: "R / DBL-CLICK" },
];

export function AetherHud() {
  const activeMaterial = useAetherStore((s) => s.activeMaterial);
  const frozen = useAetherStore((s) => s.frozen);
  const backend = useAetherStore((s) => s.backend);
  const audioMode = useAetherStore((s) => s.audioMode);
  const helpOpen = useAetherStore((s) => s.helpOpen);
  const telemetry = useAetherStore((s) => s.telemetry);

  const setMaterial = useAetherStore((s) => s.setMaterial);
  const toggleFrozen = useAetherStore((s) => s.toggleFrozen);
  const setAudioMode = useAetherStore((s) => s.setAudioMode);
  const toggleHelp = useAetherStore((s) => s.toggleHelp);
  const setHelpOpen = useAetherStore((s) => s.setHelpOpen);

  const activePreset = MATERIAL_PRESETS[activeMaterial];
  const activeIndex = MATERIAL_ORDER.indexOf(activeMaterial);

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
        ? "#6EE7B7"
        : "rgba(226, 232, 240, 0.55)";

  const statusDotGlow =
    backend === "webgpu"
      ? "0 0 10px rgba(125, 211, 252, 0.85)"
      : backend === "webgl2"
        ? "0 0 10px rgba(110, 231, 183, 0.78)"
        : "none";

  return (
    <div
      style={glassThemeVars}
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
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

      {/* Top-Right Floating Cluster: Audio Hooks + Frosted Liquid-Silver Freeze CTA */}
      <div className="pointer-events-auto absolute top-5 right-5 flex flex-col items-end gap-2">
        <div className="liquid-glass flex items-center gap-1.5 rounded-full p-1.5">
          <button
            type="button"
            onClick={() => setAudioMode("mic")}
            aria-pressed={audioMode === "mic"}
            title="Microphone FFT input (Phase 2)"
            className={`relative z-10 flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium tracking-[0.01em] transition-all duration-200 ${
              audioMode === "mic"
                ? "border-sky-200/40 bg-white/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                : "border-white/[0.08] bg-white/[0.04] text-white/78 hover:border-white/[0.18] hover:bg-white/[0.10] hover:text-white"
            }`}
          >
            <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Mic</span>
          </button>

          <button
            type="button"
            onClick={() => setAudioMode("file")}
            aria-pressed={audioMode === "file"}
            title="Audio track FFT input (Phase 2)"
            className={`relative z-10 flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium tracking-[0.01em] transition-all duration-200 ${
              audioMode === "file"
                ? "border-sky-200/40 bg-white/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                : "border-white/[0.08] bg-white/[0.04] text-white/78 hover:border-white/[0.18] hover:bg-white/[0.10] hover:text-white"
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Audio</span>
          </button>

          <button
            type="button"
            onClick={toggleFrozen}
            aria-pressed={frozen}
            className={`liquid-glass-cta relative z-10 ml-0.5 flex h-8 cursor-pointer items-center rounded-full px-4 text-[12px] font-medium tracking-[0.01em] ${
              frozen
                ? "liquid-glass-cta-frozen text-sky-50"
                : "text-white/95"
            }`}
          >
            {frozen ? "Unfreeze" : "Freeze Sculpture"}
          </button>
        </div>

        {/* Whisper-subtle Phase 2 indicator when Mic or Audio is armed */}
        {audioMode !== "idle" && (
          <div className="liquid-glass rounded-full px-3 py-1 text-[10px] font-medium tracking-[0.08em] text-sky-100/80 uppercase">
            <span className="relative z-10">
              {audioMode === "mic" ? "Mic FFT · Phase 2" : "Audio FFT · Phase 2"}
            </span>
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
                  {/* Hairline divider between inactive neighbors */}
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
