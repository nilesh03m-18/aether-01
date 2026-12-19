import { describe, expect, it } from "vitest";
import {
  MATERIAL_ORDER,
  MATERIAL_PRESETS,
  cloneMaterialParams,
  easeInOutCubic,
  lerpMaterialParams,
  lerpMaterialParamsInto,
} from "@/scene/materialPresets";

describe("materialPresets", () => {
  it("defines all four materials in canonical order with unique hotkeys", () => {
    expect(MATERIAL_ORDER).toEqual(["obsidian", "bismuth", "mercury", "plasma"]);
    const hotkeys = MATERIAL_ORDER.map((id) => MATERIAL_PRESETS[id].hotkey);
    expect(hotkeys).toEqual(["1", "2", "3", "4"]);
  });

  it("matches exact physical endpoints at t=0 and t=1", () => {
    const from = MATERIAL_PRESETS.obsidian;
    const to = MATERIAL_PRESETS.plasma;

    const atZero = lerpMaterialParams(from, to, 0);
    expect(atZero.metalness).toBeCloseTo(from.metalness, 6);
    expect(atZero.transmission).toBeCloseTo(from.transmission, 6);
    expect(atZero.plasmaWeight).toBeCloseTo(0, 6);

    const atOne = lerpMaterialParams(from, to, 1);
    expect(atOne.metalness).toBeCloseTo(to.metalness, 6);
    expect(atOne.transmission).toBeCloseTo(to.transmission, 6);
    expect(atOne.dispersion).toBeCloseTo(to.dispersion, 6);
    expect(atOne.plasmaWeight).toBeCloseTo(1, 6);
  });

  it("clamps interpolation factor for out-of-range inputs", () => {
    const from = MATERIAL_PRESETS.bismuth;
    const to = MATERIAL_PRESETS.mercury;

    const below = lerpMaterialParams(from, to, -0.5);
    expect(below.iridescence).toBeCloseTo(from.iridescence, 6);
    expect(below.bismuthWeight).toBeCloseTo(1, 6);

    const above = lerpMaterialParams(from, to, 2.2);
    expect(above.iridescence).toBeCloseTo(to.iridescence, 6);
    expect(above.capillaryWeight).toBeCloseTo(1, 6);
  });

  it("maintains strict parity between pure lerpMaterialParams and zero-alloc lerpMaterialParamsInto", () => {
    const from = MATERIAL_PRESETS.obsidian;
    const to = MATERIAL_PRESETS.bismuth;
    const buffer = cloneMaterialParams(from);

    lerpMaterialParamsInto(buffer, from, to, 0.37);
    const pure = lerpMaterialParams(from, to, 0.37);

    expect(buffer).toEqual(pure);
  });

  it("eases monotonically across [0, 1]", () => {
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(2)).toBe(1);

    let prev = easeInOutCubic(0);
    for (let i = 1; i <= 20; i++) {
      const next = easeInOutCubic(i / 20);
      expect(next).toBeGreaterThanOrEqual(prev);
      prev = next;
    }
  });
});
