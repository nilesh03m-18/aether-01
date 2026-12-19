import { beforeEach, describe, expect, it } from "vitest";
import {
  FERRO_FIELD_CONFIG,
  captureFrozenFieldParams,
  createInitialDipoleState,
  evaluateFerroDisplacement,
} from "@/scene/ferroFieldMath";
import { useAetherStore } from "@/store/useAetherStore";

describe("audioState & frozen snapshot parity", () => {
  beforeEach(() => {
    useAetherStore.setState({
      activeMaterial: "obsidian",
      frozen: false,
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
      telemetry: { dipoleTesla: 0.42, peakHz: 0, fps: 60, dpr: 2.0 },
    });
  });

  it("enforces exclusive audio source transitions across idle -> drone -> file -> mic -> idle", () => {
    const store = useAetherStore.getState();
    expect(store.audioMode).toBe("idle");

    store.setAudioMode("drone");
    expect(useAetherStore.getState().audioMode).toBe("drone");

    store.setAudioMode("file");
    expect(useAetherStore.getState().audioMode).toBe("file");

    store.setAudioMode("mic");
    expect(useAetherStore.getState().audioMode).toBe("mic");

    store.setAudioMode("idle");
    expect(useAetherStore.getState().audioMode).toBe("idle");
  });

  it("clamps reactivity gain, mic sensitivity, and master volume in store actions", () => {
    const store = useAetherStore.getState();

    store.setReactivityGain(0.1);
    expect(useAetherStore.getState().reactivityGain).toBe(0.5);
    store.setReactivityGain(4.2);
    expect(useAetherStore.getState().reactivityGain).toBe(2.0);

    store.setMicSensitivity(0.05);
    expect(useAetherStore.getState().micSensitivity).toBe(0.5);
    store.setMicSensitivity(8.5);
    expect(useAetherStore.getState().micSensitivity).toBe(3.0);

    store.setMasterVolume(-0.4);
    expect(useAetherStore.getState().masterVolume).toBe(0);
    store.setMasterVolume(1.9);
    expect(useAetherStore.getState().masterVolume).toBe(1);
  });

  it("toggles mute, drone intensity, and audio sheet state cleanly", () => {
    const store = useAetherStore.getState();

    store.toggleMuted();
    expect(useAetherStore.getState().muted).toBe(true);
    store.toggleMuted();
    expect(useAetherStore.getState().muted).toBe(false);

    store.setDroneIntensity("surge");
    expect(useAetherStore.getState().droneIntensity).toBe("surge");

    store.toggleAudioSheet();
    expect(useAetherStore.getState().audioSheetOpen).toBe(true);
    store.setAudioSheetTab("file");
    expect(useAetherStore.getState().audioSheetTab).toBe("file");
    store.setAudioSheetOpen(false);
    expect(useAetherStore.getState().audioSheetOpen).toBe(false);
  });

  it("preserves exact frozen audio uniforms deterministically for Phase 3 baking", () => {
    const dipole = createInitialDipoleState();
    dipole.dir = [0.2, 0.88, 0.43];
    dipole.vel = [0.1, -0.05, 0.02];
    dipole.strength = 0.86;

    const liveAudio = { bass: 0.72, mid: 0.41, treble: 0.28, pulse: 0.91 };
    const frozenParams = captureFrozenFieldParams(4.25, dipole, liveAudio);

    useAetherStore.getState().setFrozenAudioSnapshot({
      time: 4.25,
      bass: frozenParams.bass,
      mid: frozenParams.mid,
      treble: frozenParams.treble,
      pulse: frozenParams.pulse,
      energy: 0.52,
    });

    const sampleBefore = evaluateFerroDisplacement([0.2, 0.9, 0.35], frozenParams);

    // Mutate live dipole & live audio after freezing — frozen snapshot must not drift
    dipole.dir[0] = -0.9;
    dipole.strength = 0.1;
    liveAudio.bass = 0.0;
    liveAudio.pulse = 0.0;

    const sampleAfter = evaluateFerroDisplacement([0.2, 0.9, 0.35], frozenParams);
    expect(sampleAfter).toEqual(sampleBefore);
    expect(sampleAfter.radius).toBeLessThanOrEqual(
      FERRO_FIELD_CONFIG.maxSafeRadius + 1e-6,
    );
    expect(useAetherStore.getState().frozenAudioSnapshot).toEqual({
      time: 4.25,
      bass: 0.72,
      mid: 0.41,
      treble: 0.28,
      pulse: 0.91,
      energy: 0.52,
    });
  });
});
