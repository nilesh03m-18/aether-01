/**
 * Pure sharpness-first adaptive quality scaler for AETHER // 01
 * (zero Three.js imports — fully unit-testable in Node).
 */

export type QualityTier = "HIGH" | "BALANCED" | "ECO";
export type QualityMode = "AUTO" | "HIGH" | "ECO";

export interface QualityRenderSettings {
  tier: QualityTier;
  dpr: number;
  useBloomPipeline: boolean;
  bloomResolutionScale: number;
  bloomStrength: number;
  bloomRadius: number;
}

export interface DeviceCapabilityHints {
  isCoarsePointer: boolean;
  viewportMinDim: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
}

export interface QualityScalerOptions {
  nativeDpr: number;
  isSmallMobile: boolean;
  initialTier?: QualityTier;
  mode?: QualityMode;
  startMs?: number;
}

export const QUALITY_WARMUP_GRACE_MS = 5000;
export const BALANCED_DOWNGRADE_FPS = 34;
export const ECO_DOWNGRADE_FPS = 24;
export const DOWNGRADE_HOLD_MS = 3000;
export const UPGRADE_FPS = 55;
export const UPGRADE_HOLD_MS = 6000;
export const ECO_DESKTOP_DPR_CAP = 1.25;
export const ECO_MOBILE_DPR_CAP = 1.0;

function clampNativeDpr(nativeDpr: number): number {
  if (!Number.isFinite(nativeDpr)) return 1;
  return Math.min(Math.max(nativeDpr, 1), 2);
}

export function detectInitialQualityTier(
  hints: DeviceCapabilityHints,
): QualityTier {
  const lowCpu =
    hints.hardwareConcurrency !== undefined &&
    Number.isFinite(hints.hardwareConcurrency) &&
    hints.hardwareConcurrency <= 4;
  const lowMem =
    hints.deviceMemory !== undefined &&
    Number.isFinite(hints.deviceMemory) &&
    hints.deviceMemory <= 4;

  if (hints.isCoarsePointer && hints.viewportMinDim <= 768 && (lowCpu || lowMem)) {
    return "ECO";
  }
  return "HIGH";
}

export function resolveQualitySettings(
  tier: QualityTier,
  nativeDpr: number,
  isSmallMobile: boolean,
): QualityRenderSettings {
  const safeNativeDpr = clampNativeDpr(nativeDpr);

  if (tier === "HIGH") {
    return {
      tier: "HIGH",
      dpr: safeNativeDpr,
      useBloomPipeline: true,
      bloomResolutionScale: 0.5,
      bloomStrength: 0.55,
      bloomRadius: 0.35,
    };
  }

  if (tier === "BALANCED") {
    return {
      tier: "BALANCED",
      dpr: safeNativeDpr,
      useBloomPipeline: true,
      bloomResolutionScale: 0.25,
      bloomStrength: 0.32,
      bloomRadius: 0.22,
    };
  }

  return {
    tier: "ECO",
    dpr: Math.min(
      safeNativeDpr,
      isSmallMobile ? ECO_MOBILE_DPR_CAP : ECO_DESKTOP_DPR_CAP,
    ),
    useBloomPipeline: false,
    bloomResolutionScale: 0.25,
    bloomStrength: 0,
    bloomRadius: 0,
  };
}

function writeQualitySettingsInto(
  target: QualityRenderSettings,
  tier: QualityTier,
  nativeDpr: number,
  isSmallMobile: boolean,
): void {
  const safeNativeDpr = clampNativeDpr(nativeDpr);
  target.tier = tier;

  if (tier === "HIGH") {
    target.dpr = safeNativeDpr;
    target.useBloomPipeline = true;
    target.bloomResolutionScale = 0.5;
    target.bloomStrength = 0.55;
    target.bloomRadius = 0.35;
    return;
  }

  if (tier === "BALANCED") {
    target.dpr = safeNativeDpr;
    target.useBloomPipeline = true;
    target.bloomResolutionScale = 0.25;
    target.bloomStrength = 0.32;
    target.bloomRadius = 0.22;
    return;
  }

  target.dpr = Math.min(
    safeNativeDpr,
    isSmallMobile ? ECO_MOBILE_DPR_CAP : ECO_DESKTOP_DPR_CAP,
  );
  target.useBloomPipeline = false;
  target.bloomResolutionScale = 0.25;
  target.bloomStrength = 0;
  target.bloomRadius = 0;
}

/**
 * Sharpness-first adaptive quality state machine with strict hysteresis and
 * zero per-frame allocations during steady-state `update()` calls.
 */
export class QualityScaler {
  private nativeDpr: number;
  private isSmallMobile: boolean;
  private startMs: number;
  private mode: QualityMode;
  private tier: QualityTier;

  private lowBalancedHoldMs = 0;
  private lowEcoHoldMs = 0;
  private highFpsHoldMs = 0;

  private readonly settings: QualityRenderSettings;

  constructor(options: QualityScalerOptions) {
    this.nativeDpr = clampNativeDpr(options.nativeDpr);
    this.isSmallMobile = options.isSmallMobile;
    this.startMs = options.startMs ?? 0;
    this.mode = options.mode ?? "AUTO";
    this.tier =
      this.mode === "HIGH"
        ? "HIGH"
        : this.mode === "ECO"
          ? "ECO"
          : (options.initialTier ?? "HIGH");

    this.settings = resolveQualitySettings(
      this.tier,
      this.nativeDpr,
      this.isSmallMobile,
    );
  }

  public getMode(): QualityMode {
    return this.mode;
  }

  public getTier(): QualityTier {
    return this.tier;
  }

  public getSettings(): QualityRenderSettings {
    return this.settings;
  }

  public setStartMs(startMs: number): void {
    this.startMs = startMs;
    this.resetHolds();
  }

  public setNativeProfile(nativeDpr: number, isSmallMobile: boolean): boolean {
    const clampedDpr = clampNativeDpr(nativeDpr);
    const prevDpr = this.settings.dpr;
    this.nativeDpr = clampedDpr;
    this.isSmallMobile = isSmallMobile;
    writeQualitySettingsInto(
      this.settings,
      this.tier,
      this.nativeDpr,
      this.isSmallMobile,
    );
    return Math.abs(this.settings.dpr - prevDpr) > 1e-4;
  }

  public setMode(mode: QualityMode): boolean {
    const prevTier = this.tier;
    const prevDpr = this.settings.dpr;
    const prevBloom = this.settings.useBloomPipeline;
    const prevScale = this.settings.bloomResolutionScale;

    this.mode = mode;
    this.resetHolds();

    if (mode === "HIGH") {
      this.tier = "HIGH";
    } else if (mode === "ECO") {
      this.tier = "ECO";
    }

    writeQualitySettingsInto(
      this.settings,
      this.tier,
      this.nativeDpr,
      this.isSmallMobile,
    );

    return (
      this.tier !== prevTier ||
      Math.abs(this.settings.dpr - prevDpr) > 1e-4 ||
      this.settings.useBloomPipeline !== prevBloom ||
      this.settings.bloomResolutionScale !== prevScale
    );
  }

  public update(nowMs: number, dtMs: number, rollingFps: number): boolean {
    if (
      this.mode !== "AUTO" ||
      dtMs <= 0 ||
      !Number.isFinite(dtMs) ||
      !Number.isFinite(rollingFps) ||
      nowMs - this.startMs < QUALITY_WARMUP_GRACE_MS
    ) {
      return false;
    }

    if (this.tier === "HIGH") {
      if (rollingFps < BALANCED_DOWNGRADE_FPS) {
        this.lowBalancedHoldMs += dtMs;
        this.highFpsHoldMs = 0;
        if (this.lowBalancedHoldMs >= DOWNGRADE_HOLD_MS) {
          this.transitionTo("BALANCED");
          return true;
        }
      } else {
        this.lowBalancedHoldMs = 0;
      }
      return false;
    }

    if (this.tier === "BALANCED") {
      if (rollingFps < ECO_DOWNGRADE_FPS) {
        this.lowEcoHoldMs += dtMs;
        this.highFpsHoldMs = 0;
        if (this.lowEcoHoldMs >= DOWNGRADE_HOLD_MS) {
          this.transitionTo("ECO");
          return true;
        }
      } else if (rollingFps > UPGRADE_FPS) {
        this.highFpsHoldMs += dtMs;
        this.lowEcoHoldMs = 0;
        if (this.highFpsHoldMs >= UPGRADE_HOLD_MS) {
          this.transitionTo("HIGH");
          return true;
        }
      } else {
        this.lowEcoHoldMs = 0;
        this.highFpsHoldMs = 0;
      }
      return false;
    }

    // ECO tier
    if (rollingFps > UPGRADE_FPS) {
      this.highFpsHoldMs += dtMs;
      if (this.highFpsHoldMs >= UPGRADE_HOLD_MS) {
        this.transitionTo("BALANCED");
        return true;
      }
    } else {
      this.highFpsHoldMs = 0;
    }
    return false;
  }

  private transitionTo(nextTier: QualityTier): void {
    this.tier = nextTier;
    this.resetHolds();
    writeQualitySettingsInto(
      this.settings,
      this.tier,
      this.nativeDpr,
      this.isSmallMobile,
    );
  }

  private resetHolds(): void {
    this.lowBalancedHoldMs = 0;
    this.lowEcoHoldMs = 0;
    this.highFpsHoldMs = 0;
  }
}
