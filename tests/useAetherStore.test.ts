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
});
