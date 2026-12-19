import { describe, expect, it } from "vitest";
import {
  ECO_DESKTOP_DPR_CAP,
  ECO_MOBILE_DPR_CAP,
  QUALITY_WARMUP_GRACE_MS,
  QualityScaler,
  detectInitialQualityTier,
  resolveQualitySettings,
} from "@/scene/qualityScaler";

describe("qualityScaler", () => {
  it("selects HIGH on desktop and ECO only on constrained mobile devices", () => {
    expect(
      detectInitialQualityTier({
        isCoarsePointer: false,
        viewportMinDim: 1080,
        hardwareConcurrency: 16,
        deviceMemory: 32,
      }),
    ).toBe("HIGH");

    expect(
      detectInitialQualityTier({
        isCoarsePointer: true,
        viewportMinDim: 390,
        hardwareConcurrency: 8,
        deviceMemory: 8,
      }),
    ).toBe("HIGH");

    expect(
      detectInitialQualityTier({
        isCoarsePointer: true,
        viewportMinDim: 390,
        hardwareConcurrency: 4,
        deviceMemory: 8,
      }),
    ).toBe("ECO");

    expect(
      detectInitialQualityTier({
        isCoarsePointer: true,
        viewportMinDim: 720,
        hardwareConcurrency: 6,
        deviceMemory: 4,
      }),
    ).toBe("ECO");
  });

  it("ignores low FPS during the mandatory 5-second startup warmup grace period", () => {
    const scaler = new QualityScaler({
      nativeDpr: 2,
      isSmallMobile: false,
      startMs: 1000,
    });

    // Simulate severe lag across the entire 0..4999ms warmup window
    for (let t = 1500; t < 1000 + QUALITY_WARMUP_GRACE_MS; t += 500) {
      expect(scaler.update(t, 500, 12)).toBe(false);
    }

    expect(scaler.getTier()).toBe("HIGH");
    expect(scaler.getSettings().dpr).toBe(2);
    expect(scaler.getSettings().useBloomPipeline).toBe(true);
  });

  it("steps HIGH -> BALANCED while preserving full native DPR after 3s below 34 FPS", () => {
    const scaler = new QualityScaler({
      nativeDpr: 2,
      isSmallMobile: false,
      startMs: 0,
    });

    // First 2.5s below threshold — should not downgrade yet
    expect(scaler.update(5500, 1000, 30)).toBe(false);
    expect(scaler.update(6500, 1000, 30)).toBe(false);
    expect(scaler.update(7000, 500, 30)).toBe(false);
    expect(scaler.getTier()).toBe("HIGH");

    // Reaching 3.0s triggers BALANCED while preserving crisp DPR = 2.0
    expect(scaler.update(7500, 500, 30)).toBe(true);
    expect(scaler.getTier()).toBe("BALANCED");
    expect(scaler.getSettings().dpr).toBe(2);
    expect(scaler.getSettings().useBloomPipeline).toBe(true);
    expect(scaler.getSettings().bloomResolutionScale).toBe(0.25);
    expect(scaler.getSettings().bloomStrength).toBeLessThan(0.55);
  });

  it("steps BALANCED -> ECO after 3s below 24 FPS and caps DPR / bypasses bloom", () => {
    const desktop = new QualityScaler({
      nativeDpr: 2,
      isSmallMobile: false,
      initialTier: "BALANCED",
      startMs: 0,
    });

    expect(desktop.update(6000, 1500, 20)).toBe(false);
    expect(desktop.update(7500, 1500, 20)).toBe(true);
    expect(desktop.getTier()).toBe("ECO");
    expect(desktop.getSettings().dpr).toBe(ECO_DESKTOP_DPR_CAP);
    expect(desktop.getSettings().useBloomPipeline).toBe(false);

    const mobile = resolveQualitySettings("ECO", 2, true);
    expect(mobile.dpr).toBe(ECO_MOBILE_DPR_CAP);
    expect(mobile.useBloomPipeline).toBe(false);
  });

  it("requires 6+ sustained seconds above 55 FPS per upgrade step with zero oscillation", () => {
    const scaler = new QualityScaler({
      nativeDpr: 2,
      isSmallMobile: false,
      initialTier: "ECO",
      startMs: 0,
    });

    // 4s high FPS, then a dip resets the hold timer
    expect(scaler.update(6000, 4000, 60)).toBe(false);
    expect(scaler.update(6500, 500, 50)).toBe(false);
    expect(scaler.update(11500, 5000, 60)).toBe(false);
    expect(scaler.getTier()).toBe("ECO");

    // One more second reaches 6s continuous recovery -> BALANCED
    expect(scaler.update(12500, 1000, 60)).toBe(true);
    expect(scaler.getTier()).toBe("BALANCED");
    expect(scaler.getSettings().dpr).toBe(2);

    // Another 6s continuous recovery -> HIGH
    expect(scaler.update(15500, 3000, 60)).toBe(false);
    expect(scaler.update(18500, 3000, 60)).toBe(true);
    expect(scaler.getTier()).toBe("HIGH");
    expect(scaler.getSettings().bloomResolutionScale).toBe(0.5);
  });

  it("honors manual HIGH / ECO overrides and resets timers when returning to AUTO", () => {
    const scaler = new QualityScaler({
      nativeDpr: 2,
      isSmallMobile: false,
      startMs: 0,
    });

    // Lock ECO immediately even before warmup finishes
    expect(scaler.setMode("ECO")).toBe(true);
    expect(scaler.getTier()).toBe("ECO");
    expect(scaler.getSettings().useBloomPipeline).toBe(false);
    expect(scaler.update(20000, 10000, 120)).toBe(false);
    expect(scaler.getTier()).toBe("ECO");

    // Lock HIGH immediately and ignore terrible FPS
    expect(scaler.setMode("HIGH")).toBe(true);
    expect(scaler.getTier()).toBe("HIGH");
    expect(scaler.getSettings().dpr).toBe(2);
    expect(scaler.update(30000, 10000, 10)).toBe(false);
    expect(scaler.getTier()).toBe("HIGH");

    // Returning to AUTO resets streak timers so a single low sample does not downgrade
    scaler.setMode("AUTO");
    expect(scaler.update(31000, 1000, 15)).toBe(false);
    expect(scaler.getTier()).toBe("HIGH");
  });
});
