import { beforeEach, describe, expect, it } from "vitest";
import { useAetherStore } from "@/store/useAetherStore";

describe("useAetherStore", () => {
  beforeEach(() => {
    useAetherStore.setState({
      activeMaterial: "obsidian",
      frozen: false,
      backend: "initializing",
      audioMode: "idle",
      helpOpen: false,
      telemetry: { dipoleTesla: 0.42, fps: 60, dpr: 2.0 },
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

  it("tracks backend detection, audio mode toggling, and help sheet", () => {
    useAetherStore.getState().setBackend("webgpu");
    expect(useAetherStore.getState().backend).toBe("webgpu");

    useAetherStore.getState().setAudioMode("mic");
    expect(useAetherStore.getState().audioMode).toBe("mic");
    // Clicking active audio mode toggles back to idle
    useAetherStore.getState().setAudioMode("mic");
    expect(useAetherStore.getState().audioMode).toBe("idle");

    useAetherStore.getState().toggleHelp();
    expect(useAetherStore.getState().helpOpen).toBe(true);
    useAetherStore.getState().setHelpOpen(false);
    expect(useAetherStore.getState().helpOpen).toBe(false);
  });

  it("updates telemetry and increments camera reset token", () => {
    useAetherStore.getState().setTelemetry({
      dipoleTesla: 1.12,
      fps: 120,
      dpr: 1.5,
    });
    expect(useAetherStore.getState().telemetry).toEqual({
      dipoleTesla: 1.12,
      fps: 120,
      dpr: 1.5,
    });

    useAetherStore.getState().requestCameraReset();
    useAetherStore.getState().requestCameraReset();
    expect(useAetherStore.getState().cameraResetToken).toBe(2);
  });
});
