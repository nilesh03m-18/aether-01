export type MaterialId = "obsidian" | "bismuth" | "mercury" | "plasma";

export const MATERIAL_ORDER: readonly MaterialId[] = [
  "obsidian",
  "bismuth",
  "mercury",
  "plasma",
] as const;

export const MATERIAL_MORPH_DURATION_MS = 450;

export interface MaterialParams {
  /** sRGB channels in [0, 1] */
  color: [number, number, number];
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence: number;
  iridescenceIOR: number;
  iridescenceThicknessMin: number;
  iridescenceThicknessMax: number;
  transmission: number;
  thickness: number;
  ior: number;
  dispersion: number;
  /** Smoothly blends Bismuth thin-film spectral tinting in TSL */
  bismuthWeight: number;
  /** Smoothly blends Mercury capillary ripple micro-normals in TSL */
  capillaryWeight: number;
  /** Smoothly blends Plasma glass internal caustic emissive glow in TSL */
  plasmaWeight: number;
}

export interface HudRimStyle {
  borderColor: string;
  glowColor: string;
  accentDot: string;
  lensTint: string;
}

export interface MaterialPreset extends MaterialParams {
  id: MaterialId;
  label: string;
  hotkey: "1" | "2" | "3" | "4";
  hudRim: HudRimStyle;
}

export const MATERIAL_PRESETS: Record<MaterialId, MaterialPreset> = {
  obsidian: {
    id: "obsidian",
    label: "Obsidian",
    hotkey: "1",
    color: [0x07 / 255, 0x08 / 255, 0x0a / 255],
    metalness: 0.96,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 0.0,
    iridescenceIOR: 1.3,
    iridescenceThicknessMin: 120,
    iridescenceThicknessMax: 400,
    transmission: 0.0,
    thickness: 0.0,
    ior: 1.5,
    dispersion: 0.0,
    bismuthWeight: 0.0,
    capillaryWeight: 0.0,
    plasmaWeight: 0.0,
    hudRim: {
      borderColor: "rgba(255, 255, 255, 0.14)",
      glowColor: "rgba(226, 232, 240, 0.06)",
      accentDot: "#7DD3FC",
      lensTint: "rgba(255, 255, 255, 0.16)",
    },
  },
  bismuth: {
    id: "bismuth",
    label: "Bismuth",
    hotkey: "2",
    color: [0x18 / 255, 0x16 / 255, 0x20 / 255],
    metalness: 1.0,
    roughness: 0.12,
    clearcoat: 0.65,
    clearcoatRoughness: 0.08,
    iridescence: 1.0,
    iridescenceIOR: 1.65,
    iridescenceThicknessMin: 180,
    iridescenceThicknessMax: 580,
    transmission: 0.0,
    thickness: 0.0,
    ior: 1.5,
    dispersion: 0.0,
    bismuthWeight: 1.0,
    capillaryWeight: 0.0,
    plasmaWeight: 0.0,
    hudRim: {
      borderColor: "rgba(167, 139, 250, 0.24)",
      glowColor: "rgba(45, 212, 191, 0.11)",
      accentDot: "#5EEAD4",
      lensTint: "rgba(196, 181, 253, 0.18)",
    },
  },
  mercury: {
    id: "mercury",
    label: "Mercury",
    hotkey: "3",
    color: [0xe8 / 255, 0xed / 255, 0xf2 / 255],
    metalness: 1.0,
    roughness: 0.03,
    clearcoat: 0.35,
    clearcoatRoughness: 0.02,
    iridescence: 0.0,
    iridescenceIOR: 1.3,
    iridescenceThicknessMin: 120,
    iridescenceThicknessMax: 400,
    transmission: 0.0,
    thickness: 0.0,
    ior: 1.5,
    dispersion: 0.0,
    bismuthWeight: 0.0,
    capillaryWeight: 1.0,
    plasmaWeight: 0.0,
    hudRim: {
      borderColor: "rgba(248, 250, 252, 0.26)",
      glowColor: "rgba(241, 245, 249, 0.10)",
      accentDot: "#E2E8F0",
      lensTint: "rgba(241, 245, 249, 0.20)",
    },
  },
  plasma: {
    id: "plasma",
    label: "Plasma",
    hotkey: "4",
    color: [0xea / 255, 0xf6 / 255, 0xff / 255],
    metalness: 0.0,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.35,
    iridescenceIOR: 1.48,
    iridescenceThicknessMin: 220,
    iridescenceThicknessMax: 440,
    transmission: 1.0,
    thickness: 1.8,
    ior: 1.52,
    dispersion: 0.85,
    bismuthWeight: 0.0,
    capillaryWeight: 0.0,
    plasmaWeight: 1.0,
    hudRim: {
      borderColor: "rgba(125, 211, 252, 0.28)",
      glowColor: "rgba(56, 217, 255, 0.15)",
      accentDot: "#38D9FF",
      lensTint: "rgba(125, 211, 252, 0.20)",
    },
  },
};

export function clamp01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function cloneMaterialParams(p: MaterialParams): MaterialParams {
  return {
    color: [p.color[0], p.color[1], p.color[2]],
    metalness: p.metalness,
    roughness: p.roughness,
    clearcoat: p.clearcoat,
    clearcoatRoughness: p.clearcoatRoughness,
    iridescence: p.iridescence,
    iridescenceIOR: p.iridescenceIOR,
    iridescenceThicknessMin: p.iridescenceThicknessMin,
    iridescenceThicknessMax: p.iridescenceThicknessMax,
    transmission: p.transmission,
    thickness: p.thickness,
    ior: p.ior,
    dispersion: p.dispersion,
    bismuthWeight: p.bismuthWeight,
    capillaryWeight: p.capillaryWeight,
    plasmaWeight: p.plasmaWeight,
  };
}

/**
 * Zero-allocation in-place linear interpolation for the render loop.
 */
export function lerpMaterialParamsInto(
  out: MaterialParams,
  from: MaterialParams,
  to: MaterialParams,
  t: number,
): MaterialParams {
  const k = clamp01(t);
  out.color[0] = lerp(from.color[0], to.color[0], k);
  out.color[1] = lerp(from.color[1], to.color[1], k);
  out.color[2] = lerp(from.color[2], to.color[2], k);
  out.metalness = lerp(from.metalness, to.metalness, k);
  out.roughness = lerp(from.roughness, to.roughness, k);
  out.clearcoat = lerp(from.clearcoat, to.clearcoat, k);
  out.clearcoatRoughness = lerp(from.clearcoatRoughness, to.clearcoatRoughness, k);
  out.iridescence = lerp(from.iridescence, to.iridescence, k);
  out.iridescenceIOR = lerp(from.iridescenceIOR, to.iridescenceIOR, k);
  out.iridescenceThicknessMin = lerp(
    from.iridescenceThicknessMin,
    to.iridescenceThicknessMin,
    k,
  );
  out.iridescenceThicknessMax = lerp(
    from.iridescenceThicknessMax,
    to.iridescenceThicknessMax,
    k,
  );
  out.transmission = lerp(from.transmission, to.transmission, k);
  out.thickness = lerp(from.thickness, to.thickness, k);
  out.ior = lerp(from.ior, to.ior, k);
  out.dispersion = lerp(from.dispersion, to.dispersion, k);
  out.bismuthWeight = lerp(from.bismuthWeight, to.bismuthWeight, k);
  out.capillaryWeight = lerp(from.capillaryWeight, to.capillaryWeight, k);
  out.plasmaWeight = lerp(from.plasmaWeight, to.plasmaWeight, k);
  return out;
}

export function lerpMaterialParams(
  from: MaterialParams,
  to: MaterialParams,
  t: number,
): MaterialParams {
  const out = cloneMaterialParams(from);
  return lerpMaterialParamsInto(out, from, to, t);
}
