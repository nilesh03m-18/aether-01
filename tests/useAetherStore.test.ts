import { beforeEach, describe, expect, it } from "vitest";
import { useAetherStore } from "@/store/useAetherStore";

describe("useAetherStore", () => {
  beforeEach(() => {
    useAetherStore.setState({
      activeMaterial: "obsidian",
      frozen: false,
      backend: "initializing",
      audioMode: "idle",
      audioSheetOpen: false,
      audioSheetTab: "drone",
      muted: false,
      masterVolume: 0.78,
      reactivityGain: 1.0,
      micSensitivity: 1.2,
      droneIntensity: "ambient",
      audioToast: null,
      frozenAudioSnapshot: null,
      exportSheetOpen: false,
      glbScope: "core",
      wallpaperStyle: "clean",
      isExportingGlb: false,
      isExportingWallpaper: false,
      qualityMode: "AUTO",
      qualityTier: "HIGH",
      rendererError: null,
      helpOpen: false,
      telemetry: { dipoleTesla: 0.42, peakHz: 0, fps: 60, dpr: 2.0 },
      cameraResetToken: 0,
    });
  });

  it("switches materials and toggles freeze state cleanly", () => {
    useAetherStore.getState().setMaterial("bismuth");
    expect(useAetherStore.getState().activeMaterial).toBe("bismuth");

    useAetherStore.getState().toggleFrozen();
    expect(useAetherStore.getState().frozen).toBe(true);

    useAetherStore.getState().toggleFrozen();
    expect(useAetherStore.getState().frozen).toBe(false);
  });

  it("tracks backend detection, audio mode switching, and help sheet", () => {
    useAetherStore.getState().setBackend("webgpu");
    expect(useAetherStore.getState().backend).toBe("webgpu");

    useAetherStore.getState().setAudioMode("mic");
    expect(useAetherStore.getState().audioMode).toBe("mic");
    useAetherStore.getState().setAudioMode("idle");
    expect(useAetherStore.getState().audioMode).toBe("idle");

    useAetherStore.getState().toggleHelp();
    expect(useAetherStore.getState().helpOpen).toBe(true);
    useAetherStore.getState().setHelpOpen(false);
    expect(useAetherStore.getState().helpOpen).toBe(false);
  });

  it("updates telemetry and increments camera reset token", () => {
    useAetherStore.getState().setTelemetry({
      dipoleTesla: 1.12,
      peakHz: 142,
      fps: 120,
      dpr: 1.5,
    });
    expect(useAetherStore.getState().telemetry).toEqual({
      dipoleTesla: 1.12,
      peakHz: 142,
      fps: 120,
      dpr: 1.5,
    });

    useAetherStore.getState().requestCameraReset();
    useAetherStore.getState().requestCameraReset();
    expect(useAetherStore.getState().cameraResetToken).toBe(2);
  });

  it("enforces mutual exclusion between exportSheetOpen and audioSheetOpen", () => {
    const store = useAetherStore.getState();

    store.setAudioSheetOpen(true);
    expect(useAetherStore.getState().audioSheetOpen).toBe(true);
    expect(useAetherStore.getState().exportSheetOpen).toBe(false);

    // Opening export sheet closes audio sheet
    store.setExportSheetOpen(true);
    expect(useAetherStore.getState().exportSheetOpen).toBe(true);
    expect(useAetherStore.getState().audioSheetOpen).toBe(false);

    // Toggling audio sheet open closes export sheet
    store.toggleAudioSheet();
    expect(useAetherStore.getState().audioSheetOpen).toBe(true);
    expect(useAetherStore.getState().exportSheetOpen).toBe(false);

    // Toggling export sheet open closes audio sheet
    store.toggleExportSheet();
    expect(useAetherStore.getState().exportSheetOpen).toBe(true);
    expect(useAetherStore.getState().audioSheetOpen).toBe(false);

    // Closing export sheet leaves audio sheet closed
    store.toggleExportSheet();
    expect(useAetherStore.getState().exportSheetOpen).toBe(false);
    expect(useAetherStore.getState().audioSheetOpen).toBe(false);
  });

  it("transitions glbScope, wallpaperStyle, and export progress flags", () => {
    const store = useAetherStore.getState();

    expect(store.glbScope).toBe("core");
    store.setGlbScope("core-ring");
    expect(useAetherStore.getState().glbScope).toBe("core-ring");

    expect(store.wallpaperStyle).toBe("clean");
    store.setWallpaperStyle("spec-card");
    expect(useAetherStore.getState().wallpaperStyle).toBe("spec-card");

    expect(store.isExportingGlb).toBe(false);
    store.setIsExportingGlb(true);
    expect(useAetherStore.getState().isExportingGlb).toBe(true);
    store.setIsExportingGlb(false);
    expect(useAetherStore.getState().isExportingGlb).toBe(false);

    expect(store.isExportingWallpaper).toBe(false);
    store.setIsExportingWallpaper(true);
    expect(useAetherStore.getState().isExportingWallpaper).toBe(true);
    store.setIsExportingWallpaper(false);
    expect(useAetherStore.getState().isExportingWallpaper).toBe(false);
  });

  it("tracks qualityMode, qualityTier, and rendererError recovery state", () => {
    const store = useAetherStore.getState();

    expect(store.qualityMode).toBe("AUTO");
    expect(store.qualityTier).toBe("HIGH");
    expect(store.rendererError).toBeNull();

    store.setQualityMode("ECO");
    store.setQualityTier("ECO");
    expect(useAetherStore.getState().qualityMode).toBe("ECO");
    expect(useAetherStore.getState().qualityTier).toBe("ECO");

    store.setRendererError({
      reason: "context-lost",
      title: "Graphics Context Interrupted",
      message: "Reload to restore.",
    });
    expect(useAetherStore.getState().rendererError?.reason).toBe("context-lost");

    store.setRendererError(null);
    expect(useAetherStore.getState().rendererError).toBeNull();
  });
});
