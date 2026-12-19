import { describe, expect, it } from "vitest";
import {
  DEFAULT_OG_TITLE,
  MATERIAL_OG_PALETTES,
  resolveOgPresetMeta,
} from "@/lib/ogPresetMeta";
import {
  GALLERY_PRESETS,
  encodeSculpturePreset,
} from "@/lib/presetCodec";

const FORBIDDEN_WARM_HEX = /#(ff5500|ef4444|f97316|dc2626|ea580c)/i;

describe("ogPresetMeta", () => {
  it("decodes all four curated gallery presets into tailored OG metadata", () => {
    for (const preset of GALLERY_PRESETS) {
      const token = encodeSculpturePreset(preset.snapshot);
      const meta = resolveOgPresetMeta(token);

      expect(meta.isPreset).toBe(true);
      if (!meta.isPreset) continue;

      expect(meta.materialId).toBe(preset.snapshot.material);
      expect(meta.materialLabel).toBe(preset.snapshot.material.toUpperCase());
      expect(meta.stateLabel).toBe("FROZEN");
      expect(meta.dipoleTeslaFormatted).toMatch(/^\d+\.\d{2} T$/);
      expect(meta.peakHzFormatted).toMatch(/^\d+ HZ$/);
      expect(meta.title).toContain(meta.materialLabel);
      expect(meta.token).toBe(token);
    }
  });

  it("handles zero peakHz and live (unfrozen) presets cleanly", () => {
    const livePreset = {
      ...GALLERY_PRESETS[0]!.snapshot,
      frozen: false,
      audio: {
        ...GALLERY_PRESETS[0]!.snapshot.audio,
        peakHz: 0,
      },
    };
    const token = encodeSculpturePreset(livePreset);
    const meta = resolveOgPresetMeta(token);

    expect(meta.isPreset).toBe(true);
    if (!meta.isPreset) return;
    expect(meta.stateLabel).toBe("LIVE");
    expect(meta.peakHzFormatted).toBe("— HZ");
  });

  it("falls back cleanly for missing, array, truncated, and corrupted tokens", () => {
    const cases: Array<string | string[] | null | undefined> = [
      undefined,
      null,
      "",
      "   ",
      "not-a-preset",
      "v1_truncated",
      "v1_" + "A".repeat(67),
      [encodeSculpturePreset(GALLERY_PRESETS[1]!.snapshot), "ignored"],
    ];

    for (let i = 0; i < cases.length - 1; i++) {
      const meta = resolveOgPresetMeta(cases[i]);
      expect(meta.isPreset).toBe(false);
      expect(meta.title).toBe(DEFAULT_OG_TITLE);
    }

    // First entry of an array param is decoded safely
    const arrayMeta = resolveOgPresetMeta(cases[cases.length - 1]);
    expect(arrayMeta.isPreset).toBe(true);
    if (arrayMeta.isPreset) {
      expect(arrayMeta.materialId).toBe("bismuth");
    }
  });

  it("contains strictly obsidian/platinum/teal-violet/silver/cyan OG palettes", () => {
    for (const palette of Object.values(MATERIAL_OG_PALETTES)) {
      expect(JSON.stringify(palette)).not.toMatch(FORBIDDEN_WARM_HEX);
    }
  });
});
