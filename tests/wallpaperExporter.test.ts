import { describe, expect, it } from "vitest";
import type { SculptureSnapshot } from "@/scene/sculptureSnapshot";
import {
  buildSpecCardLabels,
  DEFAULT_WALLPAPER_HEIGHT,
  DEFAULT_WALLPAPER_WIDTH,
  formatWallpaperFilename,
  resolveWallpaperDimensions,
} from "@/scene/wallpaperExporter";

function makeSnapshot(overrides: Partial<SculptureSnapshot> = {}): SculptureSnapshot {
  return {
    material: "obsidian",
    frozen: true,
    time: 3.14,
    dipoleDir: [0, 0.85, 0.52],
    dipoleStrength: 0.5,
    dipoleVel: [0, 0, 0],
    audio: {
      bass: 0.2,
      mid: 0.1,
      treble: 0.05,
      pulse: 0.0,
      audioEnergy: 0.15,
      peakHz: 142.4,
    },
    ringAngles: {
      outer: 0.02,
      inner: 0.35,
    },
    cameraPose: {
      position: [0, 3.2, 6.2],
      target: [0, 0, 0],
    },
    reactivityGain: 1.0,
    ...overrides,
  };
}

describe("wallpaperExporter", () => {
  it("returns 4K default dimensions when within GPU limit or limit is omitted", () => {
    expect(resolveWallpaperDimensions()).toEqual({
      width: DEFAULT_WALLPAPER_WIDTH,
      height: DEFAULT_WALLPAPER_HEIGHT,
      downgraded: false,
    });
    expect(resolveWallpaperDimensions(3840, 2160, 8192)).toEqual({
      width: 3840,
      height: 2160,
      downgraded: false,
    });
    expect(resolveWallpaperDimensions(3840, 2160, 3840)).toEqual({
      width: 3840,
      height: 2160,
      downgraded: false,
    });
  });

  it("steps down cleanly through 2560×1440 and 1920×1080 fallback tiers", () => {
    expect(resolveWallpaperDimensions(3840, 2160, 3072)).toEqual({
      width: 2560,
      height: 1440,
      downgraded: true,
    });
    expect(resolveWallpaperDimensions(3840, 2160, 2048)).toEqual({
      width: 1920,
      height: 1080,
      downgraded: true,
    });
  });

  it("proportionally clamps tiny GPU limits to even dimensions with 320×180 minimum", () => {
    const midTiny = resolveWallpaperDimensions(3840, 2160, 1024);
    expect(midTiny.downgraded).toBe(true);
    expect(midTiny.width).toBeLessThanOrEqual(1024);
    expect(midTiny.height).toBeLessThanOrEqual(1024);
    expect(midTiny.width % 2).toBe(0);
    expect(midTiny.height % 2).toBe(0);
    expect(midTiny.width).toBe(1024);
    expect(midTiny.height).toBe(576);

    const floorTiny = resolveWallpaperDimensions(3840, 2160, 200);
    expect(floorTiny).toEqual({
      width: 320,
      height: 180,
      downgraded: true,
    });
  });

  it("formats deterministic wallpaper filenames", () => {
    const date = new Date(2026, 0, 5, 21, 9, 4);
    expect(formatWallpaperFilename("plasma", date)).toBe(
      "aether-01-4k-plasma-20260105-210904.png",
    );
  });

  it("builds spec-card telemetry labels with dash fallback when peakHz <= 0", () => {
    const active = buildSpecCardLabels(makeSnapshot({ material: "mercury" }), 3840, 2160);
    expect(active.left).toBe("AETHER // 01  ·  MERCURY");
    expect(active.right).toMatch(/^\d+\.\d{2} T  ·  142 HZ  ·  3840×2160$/);

    const silent = buildSpecCardLabels(
      makeSnapshot({
        material: "bismuth",
        audio: {
          bass: 0,
          mid: 0,
          treble: 0,
          pulse: 0,
          audioEnergy: 0,
          peakHz: 0,
        },
      }),
      1920,
      1080,
    );
    expect(silent.left).toBe("AETHER // 01  ·  BISMUTH");
    expect(silent.right).toMatch(/^\d+\.\d{2} T  ·  — HZ  ·  1920×1080$/);
  });
});
