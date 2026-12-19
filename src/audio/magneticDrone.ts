import type { MaterialId } from "@/scene/materialPresets";
import type { DroneIntensity } from "@/store/useAetherStore";

export interface DroneVoicing {
  baseFreq: number;
  harm1Ratio: number;
  harm2Ratio: number;
  airRatio: number;
  harm1Type: OscillatorType;
  harm2Type: OscillatorType;
  baseCutoff: number;
  baseQ: number;
  airGain: number;
  shimmerFeedback: number;
}

/**
 * Distinct harmonic voicings aligned with the 4 morphable ferrofluid materials.
 */
export const DRONE_MATERIAL_VOICINGS: Record<MaterialId, DroneVoicing> = {
  obsidian: {
    baseFreq: 55, // A1
    harm1Ratio: 1.5, // E2 (dark fifth)
    harm2Ratio: 2.0, // A2 (sub-octave monolith)
    airRatio: 3.0, // E3
    harm1Type: "triangle",
    harm2Type: "sawtooth",
    baseCutoff: 240,
    baseQ: 3.2,
    airGain: 0.04,
    shimmerFeedback: 0.28,
  },
  bismuth: {
    baseFreq: 55, // A1
    harm1Ratio: 3.0, // E3 (crystalline fifth)
    harm2Ratio: 4.5, // B3 (glassy ninth)
    airRatio: 6.0, // E4
    harm1Type: "triangle",
    harm2Type: "sine",
    baseCutoff: 480,
    baseQ: 4.4,
    airGain: 0.09,
    shimmerFeedback: 0.36,
  },
  mercury: {
    baseFreq: 55, // A1
    harm1Ratio: 2.0, // A2 (silver octave)
    harm2Ratio: 4.0, // A3 (liquid harmonic)
    airRatio: 6.0, // E4
    harm1Type: "triangle",
    harm2Type: "triangle",
    baseCutoff: 640,
    baseQ: 3.6,
    airGain: 0.11,
    shimmerFeedback: 0.32,
  },
  plasma: {
    baseFreq: 55, // A1
    harm1Ratio: 2.5, // C#3 (warm major tenth)
    harm2Ratio: 3.75, // G#3 (airy resonant seventh)
    airRatio: 5.0, // C#4
    harm1Type: "sine",
    harm2Type: "triangle",
    baseCutoff: 580,
    baseQ: 5.2,
    airGain: 0.12,
    shimmerFeedback: 0.42,
  },
};

function createWarmthCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(1.4);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * 1.4) / norm;
  }
  return curve;
}

interface ActiveDroneGraph {
  ctx: AudioContext;
  oscSub: OscillatorNode;
  oscHarm1: OscillatorNode;
  oscHarm2: OscillatorNode;
  oscAir: OscillatorNode;
  lfoPulse: OscillatorNode;
  lfoFilter: OscillatorNode;
  subPulseGain: GainNode;
  airGain: GainNode;
  lfoPulseAmpGain: GainNode;
  lfoPulseFilterGain: GainNode;
  lfoFilterDepth: GainNode;
  filter: BiquadFilterNode;
  feedbackGainL: GainNode;
  feedbackGainR: GainNode;
  droneMaster: GainNode;
  allNodes: AudioNode[];
  allOscs: OscillatorNode[];
}

/**
 * 100% procedural Web Audio ambient synthesizer with zero external samples.
 * Responds bidirectionally to cursor magnetic dipole velocity and material
 * switches via smooth zero-allocation `setTargetAtTime` parameter glides.
 */
export class MagneticDrone {
  private graph: ActiveDroneGraph | null = null;
  private warmthCurve: Float32Array<ArrayBuffer> | null = null;
  private generation = 0;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private lastMaterial: MaterialId | null = null;
  private lastIntensity: DroneIntensity | null = null;

  public start(
    ctx: AudioContext,
    outputBus: GainNode,
    materialId: MaterialId,
    intensity: DroneIntensity,
  ): void {
    this.clearStopTimer();
    if (this.graph) {
      this.teardownImmediate(this.graph);
      this.graph = null;
    }

    this.generation += 1;
    const voicing = DRONE_MATERIAL_VOICINGS[materialId];
    const now = ctx.currentTime;

    if (!this.warmthCurve) {
      this.warmthCurve = createWarmthCurve(1024);
    }

    const oscSub = ctx.createOscillator();
    oscSub.type = "sine";
    oscSub.frequency.setValueAtTime(voicing.baseFreq, now);

    const oscHarm1 = ctx.createOscillator();
    oscHarm1.type = voicing.harm1Type;
    oscHarm1.frequency.setValueAtTime(voicing.baseFreq * voicing.harm1Ratio, now);
    oscHarm1.detune.setValueAtTime(-5, now);

    const oscHarm2 = ctx.createOscillator();
    oscHarm2.type = voicing.harm2Type;
    oscHarm2.frequency.setValueAtTime(voicing.baseFreq * voicing.harm2Ratio, now);
    oscHarm2.detune.setValueAtTime(6, now);

    const oscAir = ctx.createOscillator();
    oscAir.type = "sine";
    oscAir.frequency.setValueAtTime(voicing.baseFreq * voicing.airRatio, now);
    oscAir.detune.setValueAtTime(9, now);

    const subBaseGain = ctx.createGain();
    subBaseGain.gain.setValueAtTime(0.42, now);

    const subPulseGain = ctx.createGain();
    subPulseGain.gain.setValueAtTime(intensity === "surge" ? 0.78 : 0.88, now);

    const harm1Gain = ctx.createGain();
    harm1Gain.gain.setValueAtTime(0.22, now);

    const harm2Gain = ctx.createGain();
    harm2Gain.gain.setValueAtTime(0.14, now);

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(voicing.airGain, now);

    const pannerL = ctx.createStereoPanner();
    pannerL.pan.setValueAtTime(-0.38, now);

    const pannerR = ctx.createStereoPanner();
    pannerR.pan.setValueAtTime(0.38, now);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(voicing.baseCutoff, now);
    filter.Q.setValueAtTime(voicing.baseQ, now);

    // Subtle analog warmth soft-clipper
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.warmthCurve;
    shaper.oversample = "2x";

    // Cross-fed damped stereo shimmer delay tail
    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.setValueAtTime(0.29, now);

    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.setValueAtTime(0.41, now);

    const dampL = ctx.createBiquadFilter();
    dampL.type = "lowpass";
    dampL.frequency.setValueAtTime(2200, now);

    const dampR = ctx.createBiquadFilter();
    dampR.type = "lowpass";
    dampR.frequency.setValueAtTime(1950, now);

    const feedbackGainL = ctx.createGain();
    feedbackGainL.gain.setValueAtTime(voicing.shimmerFeedback, now);

    const feedbackGainR = ctx.createGain();
    feedbackGainR.gain.setValueAtTime(voicing.shimmerFeedback, now);

    const wetPanL = ctx.createStereoPanner();
    wetPanL.pan.setValueAtTime(-0.72, now);

    const wetPanR = ctx.createStereoPanner();
    wetPanR.pan.setValueAtTime(0.72, now);

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.24, now);

    const droneMaster = ctx.createGain();
    droneMaster.gain.setValueAtTime(0.0001, now);

    // Organic magnetic pulse & filter drift LFOs
    const lfoPulse = ctx.createOscillator();
    lfoPulse.type = "sine";
    lfoPulse.frequency.setValueAtTime(intensity === "surge" ? 1.35 : 0.45, now);

    const lfoPulseAmpGain = ctx.createGain();
    lfoPulseAmpGain.gain.setValueAtTime(intensity === "surge" ? 0.34 : 0.14, now);

    const lfoPulseFilterGain = ctx.createGain();
    lfoPulseFilterGain.gain.setValueAtTime(intensity === "surge" ? 210 : 75, now);

    const lfoFilter = ctx.createOscillator();
    lfoFilter.type = "triangle";
    lfoFilter.frequency.setValueAtTime(0.17, now);

    const lfoFilterDepth = ctx.createGain();
    lfoFilterDepth.gain.setValueAtTime(65, now);

    // Connect oscillator bank -> resonant filter -> warmth shaper
    oscSub.connect(subBaseGain);
    subBaseGain.connect(subPulseGain);
    subPulseGain.connect(filter);

    oscHarm1.connect(harm1Gain);
    harm1Gain.connect(pannerL);
    pannerL.connect(filter);

    oscHarm2.connect(harm2Gain);
    harm2Gain.connect(pannerR);
    pannerR.connect(filter);

    oscAir.connect(airGain);
    airGain.connect(filter);

    // Connect LFO modulations
    lfoPulse.connect(lfoPulseAmpGain);
    lfoPulseAmpGain.connect(subPulseGain.gain);
    lfoPulse.connect(lfoPulseFilterGain);
    lfoPulseFilterGain.connect(filter.frequency);
    lfoFilter.connect(lfoFilterDepth);
    lfoFilterDepth.connect(filter.frequency);

    filter.connect(shaper);

    // Dry path
    shaper.connect(droneMaster);

    // Cross-fed damped stereo shimmer delay path
    shaper.connect(delayL);
    shaper.connect(delayR);
    delayL.connect(dampL);
    dampL.connect(wetPanL);
    wetPanL.connect(wetGain);
    dampL.connect(feedbackGainL);
    feedbackGainL.connect(delayR);

    delayR.connect(dampR);
    dampR.connect(wetPanR);
    wetPanR.connect(wetGain);
    dampR.connect(feedbackGainR);
    feedbackGainR.connect(delayL);

    wetGain.connect(droneMaster);
    droneMaster.connect(outputBus);

    // Click-free 320ms fade-in
    droneMaster.gain.linearRampToValueAtTime(0.82, now + 0.32);

    const allOscs = [oscSub, oscHarm1, oscHarm2, oscAir, lfoPulse, lfoFilter];
    for (const osc of allOscs) {
      osc.start(now);
    }

    this.graph = {
      ctx,
      oscSub,
      oscHarm1,
      oscHarm2,
      oscAir,
      lfoPulse,
      lfoFilter,
      subPulseGain,
      airGain,
      lfoPulseAmpGain,
      lfoPulseFilterGain,
      lfoFilterDepth,
      filter,
      feedbackGainL,
      feedbackGainR,
      droneMaster,
      allNodes: [
        oscSub,
        oscHarm1,
        oscHarm2,
        oscAir,
        lfoPulse,
        lfoFilter,
        subBaseGain,
        subPulseGain,
        harm1Gain,
        harm2Gain,
        airGain,
        pannerL,
        pannerR,
        filter,
        shaper,
        delayL,
        delayR,
        dampL,
        dampR,
        feedbackGainL,
        feedbackGainR,
        wetPanL,
        wetPanR,
        wetGain,
        droneMaster,
        lfoPulseAmpGain,
        lfoPulseFilterGain,
        lfoFilterDepth,
      ],
      allOscs,
    };

    this.lastMaterial = materialId;
    this.lastIntensity = intensity;
  }

  /**
   * Zero-allocation live modulation from cursor magnetic dipole physics and
   * active ferrofluid material.
   */
  public updateModulation(
    dipoleStrength: number,
    dipoleSpeed: number,
    materialId: MaterialId,
    intensity: DroneIntensity,
  ): void {
    const g = this.graph;
    if (!g) return;

    const now = g.ctx.currentTime;
    const voicing = DRONE_MATERIAL_VOICINGS[materialId];
    const safeStrength = Math.max(0, Math.min(1, dipoleStrength));
    const safeSpeed = Math.max(0, Math.min(1, dipoleSpeed));

    if (this.lastMaterial !== materialId) {
      this.lastMaterial = materialId;
      g.oscSub.frequency.setTargetAtTime(voicing.baseFreq, now, 0.22);
      g.oscHarm1.type = voicing.harm1Type;
      g.oscHarm1.frequency.setTargetAtTime(
        voicing.baseFreq * voicing.harm1Ratio,
        now,
        0.22,
      );
      g.oscHarm2.type = voicing.harm2Type;
      g.oscHarm2.frequency.setTargetAtTime(
        voicing.baseFreq * voicing.harm2Ratio,
        now,
        0.22,
      );
      g.oscAir.frequency.setTargetAtTime(
        voicing.baseFreq * voicing.airRatio,
        now,
        0.22,
      );
      g.feedbackGainL.gain.setTargetAtTime(voicing.shimmerFeedback, now, 0.25);
      g.feedbackGainR.gain.setTargetAtTime(voicing.shimmerFeedback, now, 0.25);
    }

    if (this.lastIntensity !== intensity) {
      this.lastIntensity = intensity;
      const isSurge = intensity === "surge";
      g.lfoPulse.frequency.setTargetAtTime(isSurge ? 1.35 : 0.45, now, 0.18);
      g.lfoPulseAmpGain.gain.setTargetAtTime(isSurge ? 0.34 : 0.14, now, 0.18);
      g.lfoPulseFilterGain.gain.setTargetAtTime(isSurge ? 210 : 75, now, 0.18);
      g.subPulseGain.gain.setTargetAtTime(isSurge ? 0.78 : 0.88, now, 0.18);
    }

    const intensityCutoffLift = intensity === "surge" ? 160 : 0;
    const targetCutoff = Math.max(
      160,
      Math.min(
        2800,
        voicing.baseCutoff +
          intensityCutoffLift +
          safeStrength * 480 +
          safeSpeed * 850,
      ),
    );
    const targetQ = Math.max(
      1.2,
      Math.min(9.5, voicing.baseQ + safeSpeed * 3.4 + safeStrength * 0.8),
    );
    const targetAir = voicing.airGain + safeSpeed * 0.11;

    g.filter.frequency.setTargetAtTime(targetCutoff, now, 0.08);
    g.filter.Q.setTargetAtTime(targetQ, now, 0.09);
    g.airGain.gain.setTargetAtTime(targetAir, now, 0.1);
  }

  public isActive(): boolean {
    return this.graph !== null;
  }

  public stop(): void {
    const g = this.graph;
    if (!g) return;
    this.graph = null;
    this.lastMaterial = null;
    this.lastIntensity = null;
    this.clearStopTimer();

    const gen = ++this.generation;
    const now = g.ctx.currentTime;
    try {
      g.droneMaster.gain.cancelScheduledValues(now);
      g.droneMaster.gain.setValueAtTime(
        Math.max(0.0001, g.droneMaster.gain.value),
        now,
      );
      g.droneMaster.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    } catch {
      this.teardownImmediate(g);
      return;
    }

    this.stopTimer = setTimeout(() => {
      if (this.generation === gen) {
        this.teardownImmediate(g);
      }
      this.stopTimer = null;
    }, 260);
  }

  public dispose(): void {
    this.clearStopTimer();
    this.generation += 1;
    if (this.graph) {
      this.teardownImmediate(this.graph);
      this.graph = null;
    }
    this.lastMaterial = null;
    this.lastIntensity = null;
  }

  private clearStopTimer(): void {
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  }

  private teardownImmediate(g: ActiveDroneGraph): void {
    for (const osc of g.allOscs) {
      try {
        osc.stop();
      } catch {
        // Ignore oscillators already stopped
      }
    }
    for (const node of g.allNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    }
  }
}
