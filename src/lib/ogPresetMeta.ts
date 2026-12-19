/**
 * Pure OpenGraph preset metadata resolver (zero Next.js / Three.js imports).
 *
 * Strictly obsidian / platinum / iridescent teal-violet / silver / optical cyan
 * palettes — zero red/orange accents.
 */

import { decodeSculpturePreset } from "@/lib/presetCodec";
import { MATERIAL_PRESETS, type MaterialId } from "@/scene/materialPresets";
import { computeDipoleTesla } from "@/scene/sculptureSnapshot";

export interface MaterialOgPalette {
  label: string;
  halo: string;
  rimBorder: string;
  orbCore: string;
  orbGlow: string;
  pillTint: string;
  dotColor: string;
}

export const MATERIAL_OG_PALETTES: Record<MaterialId, MaterialOgPalette> = {
  obsidian: {
    label: "OBSIDIAN",
    halo: "radial-gradient(circle at 72% 48%, rgba(203, 213, 225, 0.22) 0%, rgba(125, 211, 252, 0.08) 38%, rgba(5, 6, 8, 0) 70%)",
    rimBorder: "rgba(226, 232, 240, 0.20)",
    orbCore:
      "radial-gradient(circle at 34% 28%, rgba(248, 250, 252, 0.92) 0%, rgba(100, 116, 139, 0.45) 18%, rgba(15, 19, 26, 0.96) 46%, rgba(5, 6, 8, 1) 76%, rgba(203, 213, 225, 0.55) 100%)",
    orbGlow: "0 0 90px rgba(203, 213, 225, 0.24)",
    pillTint: "rgba(226, 232, 240, 0.11)",
    dotColor: "#E2E8F0",
  },
  bismuth: {
    label: "BISMUTH",
    halo: "radial-gradient(circle at 72% 48%, rgba(94, 234, 212, 0.26) 0%, rgba(167, 139, 250, 0.18) 36%, rgba(5, 6, 8, 0) 72%)",
    rimBorder: "rgba(167, 139, 250, 0.34)",
    orbCore:
      "radial-gradient(circle at 32% 28%, rgba(240, 253, 250, 0.92) 0%, rgba(94, 234, 212, 0.72) 22%, rgba(139, 92, 246, 0.58) 50%, rgba(30, 27, 75, 0.95) 78%, rgba(94, 234, 212, 0.65) 100%)",
    orbGlow: "0 0 110px rgba(94, 234, 212, 0.30)",
    pillTint: "rgba(167, 139, 250, 0.16)",
    dotColor: "#5EEAD4",
  },
  mercury: {
    label: "MERCURY",
    halo: "radial-gradient(circle at 72% 48%, rgba(241, 245, 249, 0.28) 0%, rgba(186, 230, 253, 0.10) 40%, rgba(5, 6, 8, 0) 72%)",
    rimBorder: "rgba(248, 250, 252, 0.32)",
    orbCore:
      "radial-gradient(circle at 32% 26%, rgba(255, 255, 255, 1) 0%, rgba(226, 232, 240, 0.94) 24%, rgba(148, 163, 184, 0.72) 52%, rgba(51, 65, 85, 0.92) 82%, rgba(241, 245, 249, 0.85) 100%)",
    orbGlow: "0 0 96px rgba(241, 245, 249, 0.32)",
    pillTint: "rgba(241, 245, 249, 0.14)",
    dotColor: "#F1F5F9",
  },
  plasma: {
    label: "PLASMA",
    halo: "radial-gradient(circle at 72% 48%, rgba(56, 217, 255, 0.34) 0%, rgba(125, 211, 252, 0.16) 40%, rgba(5, 6, 8, 0) 72%)",
    rimBorder: "rgba(125, 211, 252, 0.40)",
    orbCore:
      "radial-gradient(circle at 36% 28%, rgba(240, 249, 255, 0.98) 0%, rgba(125, 211, 252, 0.82) 24%, rgba(14, 165, 233, 0.56) 54%, rgba(12, 74, 110, 0.92) 80%, rgba(56, 217, 255, 0.78) 100%)",
    orbGlow: "0 0 120px rgba(56, 217, 255, 0.38)",
    pillTint: "rgba(125, 211, 252, 0.16)",
    dotColor: "#38D9FF",
  },
};

export interface DefaultOgPresetMeta {
  isPreset: false;
  title: string;
  description: string;
}

export interface SharedOgPresetMeta {
  isPreset: true;
  token: string;
  materialId: MaterialId;
  materialLabel: string;
  dipoleTesla: number;
  dipoleTeslaFormatted: string;
  peakHz: number;
  peakHzFormatted: string;
  frozen: boolean;
  stateLabel: "FROZEN" | "LIVE";
  palette: MaterialOgPalette;
  title: string;
  description: string;
}

export type OgPresetMeta = DefaultOgPresetMeta | SharedOgPresetMeta;

export const DEFAULT_OG_TITLE = "AETHER // 01 — Ferrofluid & Sound Sculptor";
export const DEFAULT_OG_DESCRIPTION =
  "Interactive WebGPU & TSL liquid-metal ferrofluid sculpture with real-time audio FFT reactivity, .GLB export, and 4K studio wallpapers.";

export function resolveOgPresetMeta(
  rawToken: string | string[] | null | undefined,
): OgPresetMeta {
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  if (typeof token !== "string" || token.trim().length === 0) {
    return {
      isPreset: false,
      title: DEFAULT_OG_TITLE,
      description: DEFAULT_OG_DESCRIPTION,
    };
  }

  const trimmed = token.trim();
  const decoded = decodeSculpturePreset(trimmed);
  if (!decoded.ok) {
    return {
      isPreset: false,
      title: DEFAULT_OG_TITLE,
      description: DEFAULT_OG_DESCRIPTION,
    };
  }

  const { snapshot } = decoded;
  const materialId = snapshot.material;
  const palette = MATERIAL_OG_PALETTES[materialId];
  const materialLabel = MATERIAL_PRESETS[materialId].label.toUpperCase();
  const dipoleTesla = computeDipoleTesla(
    snapshot.dipoleStrength,
    snapshot.dipoleVel,
  );
  const dipoleTeslaFormatted = `${dipoleTesla.toFixed(2)} T`;
  const peakHz = Math.round(snapshot.audio.peakHz);
  const peakHzFormatted = peakHz > 0 ? `${peakHz} HZ` : "— HZ";
  const stateLabel = snapshot.frozen ? "FROZEN" : "LIVE";

  return {
    isPreset: true,
    token: trimmed,
    materialId,
    materialLabel,
    dipoleTesla,
    dipoleTeslaFormatted,
    peakHz,
    peakHzFormatted,
    frozen: snapshot.frozen,
    stateLabel,
    palette,
    title: `AETHER // 01 · ${materialLabel} (${dipoleTeslaFormatted})`,
    description: `${stateLabel} ${materialLabel.toLowerCase()} ferrofluid sculpture · ${dipoleTeslaFormatted} dipole flux · Peak ${peakHzFormatted} · Interactive WebGPU & TSL studio.`,
  };
}
