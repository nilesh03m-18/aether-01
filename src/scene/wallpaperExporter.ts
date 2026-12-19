import type { MaterialId } from "./materialPresets";
import { computeDipoleTesla, type SculptureSnapshot } from "./sculptureSnapshot";

export type WallpaperStyle = "clean" | "spec-card";

export interface WallpaperDimensions {
  width: number;
  height: number;
  downgraded: boolean;
}

export interface CapturedFrameResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  downgraded: boolean;
}

export interface SpecCardLabels {
  left: string;
  right: string;
}

export const DEFAULT_WALLPAPER_WIDTH = 3840;
export const DEFAULT_WALLPAPER_HEIGHT = 2160;

const MIN_WALLPAPER_WIDTH = 320;
const MIN_WALLPAPER_HEIGHT = 180;

const FALLBACK_TIERS: readonly [number, number][] = [
  [2560, 1440],
  [1920, 1080],
];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatTimestamp(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `${yyyy}${mm}${dd}-${hh}${min}${ss}`;
}

function toEvenDown(value: number): number {
  const floored = Math.floor(value);
  return floored % 2 === 0 ? floored : floored - 1;
}

function clampEven(value: number, minEven: number, maxEven: number): number {
  return Math.max(minEven, Math.min(maxEven, toEvenDown(value)));
}

/**
 * Resolves output wallpaper dimensions respecting GPU `maxTextureSize` limits.
 * Steps down cleanly through 2560×1440 → 1920×1080 → proportional even clamp
 * (min 320×180), setting `downgraded: true` whenever reduced.
 */
export function resolveWallpaperDimensions(
  requestedWidth: number = DEFAULT_WALLPAPER_WIDTH,
  requestedHeight: number = DEFAULT_WALLPAPER_HEIGHT,
  maxTextureSize?: number,
): WallpaperDimensions {
  const rawW = Number.isFinite(requestedWidth) && requestedWidth > 0
    ? requestedWidth
    : DEFAULT_WALLPAPER_WIDTH;
  const rawH = Number.isFinite(requestedHeight) && requestedHeight > 0
    ? requestedHeight
    : DEFAULT_WALLPAPER_HEIGHT;

  const reqW = Math.max(MIN_WALLPAPER_WIDTH, toEvenDown(rawW));
  const reqH = Math.max(MIN_WALLPAPER_HEIGHT, toEvenDown(rawH));

  if (
    maxTextureSize === undefined ||
    !Number.isFinite(maxTextureSize) ||
    maxTextureSize <= 0
  ) {
    return { width: reqW, height: reqH, downgraded: false };
  }

  const limit = toEvenDown(maxTextureSize);
  if (Math.max(reqW, reqH) <= limit) {
    return { width: reqW, height: reqH, downgraded: false };
  }

  for (const [tierW, tierH] of FALLBACK_TIERS) {
    if (tierW <= limit && tierH <= limit && (tierW < reqW || tierH < reqH)) {
      return { width: tierW, height: tierH, downgraded: true };
    }
  }

  const scale = limit / Math.max(reqW, reqH);
  const clampedW = clampEven(
    reqW * scale,
    MIN_WALLPAPER_WIDTH,
    Math.max(MIN_WALLPAPER_WIDTH, limit),
  );
  const clampedH = clampEven(
    reqH * scale,
    MIN_WALLPAPER_HEIGHT,
    Math.max(MIN_WALLPAPER_HEIGHT, limit),
  );

  return { width: clampedW, height: clampedH, downgraded: true };
}

/**
 * Formats a deterministic studio wallpaper PNG filename:
 * `aether-01-4k-<material>-<YYYYMMDD-HHMMSS>.png`
 */
export function formatWallpaperFilename(
  material: MaterialId,
  date: Date = new Date(),
): string {
  return `aether-01-4k-${material}-${formatTimestamp(date)}.png`;
}

/**
 * Builds the minimal platinum telemetry labels for the `"spec-card"` wallpaper footer.
 */
export function buildSpecCardLabels(
  snapshot: SculptureSnapshot,
  width: number,
  height: number,
): SpecCardLabels {
  const dipoleTesla = computeDipoleTesla(snapshot.dipoleStrength, snapshot.dipoleVel);
  const peakHz = snapshot.audio.peakHz;
  const hzText =
    Number.isFinite(peakHz) && peakHz > 0 ? String(Math.round(peakHz)) : "—";

  return {
    left: `AETHER // 01  ·  ${snapshot.material.toUpperCase()}`,
    right: `${dipoleTesla.toFixed(2)} T  ·  ${hzText} HZ  ·  ${width}×${height}`,
  };
}

/**
 * Composites a captured studio frame. `"clean"` returns `sourceCanvas` untouched;
 * `"spec-card"` adds a whisper-thin bottom scrim, hairline frosted platinum rule,
 * and resolution-scaled telemetry typography (zero opaque boxes, zero red/orange).
 */
export function compositeWallpaperCanvas(
  sourceCanvas: HTMLCanvasElement,
  snapshot: SculptureSnapshot,
  style: WallpaperStyle,
): HTMLCanvasElement {
  if (style === "clean") {
    return sourceCanvas;
  }

  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;

  const ctx = out.getContext("2d");
  if (!ctx) {
    return sourceCanvas;
  }

  ctx.drawImage(sourceCanvas, 0, 0, width, height);

  // Whisper-thin studio bottom gradient scrim
  const scrimHeight = Math.round(height * 0.16);
  const scrimTop = height - scrimHeight;
  const grad = ctx.createLinearGradient(0, scrimTop, 0, height);
  grad.addColorStop(0.0, "rgba(5, 6, 8, 0.0)");
  grad.addColorStop(0.55, "rgba(5, 6, 8, 0.28)");
  grad.addColorStop(1.0, "rgba(5, 6, 8, 0.68)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, scrimTop, width, scrimHeight);

  // Layout metrics scaled proportionally to wallpaper height
  const padX = Math.round(height * 0.055);
  const bottomPad = Math.round(height * 0.036);
  const fontSize = Math.max(12, Math.round(height * 0.0145));
  const ruleY = bottomPad + fontSize + Math.round(height * 0.016);
  const ruleScreenY = height - ruleY;

  // Hairline frosted platinum divider rule
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = Math.max(1, Math.round(height * 0.0009));
  ctx.beginPath();
  ctx.moveTo(padX, ruleScreenY);
  ctx.lineTo(width - padX, ruleScreenY);
  ctx.stroke();

  const labels = buildSpecCardLabels(snapshot, width, height);
  const textY = height - bottomPad;

  ctx.font = `500 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(226, 241, 255, 0.86)";
  ctx.textAlign = "left";
  ctx.fillText(labels.left, padX, textY);

  ctx.fillStyle = "rgba(226, 241, 255, 0.64)";
  ctx.textAlign = "right";
  ctx.fillText(labels.right, width - padX, textY);

  return out;
}

/**
 * Encodes a wallpaper canvas strictly via `canvas.toBlob(..., "image/png")`
 * (zero Base64 encoding), triggers browser download, revokes the ObjectURL,
 * and resolves with the encoded PNG byte length.
 */
export function exportWallpaperCanvasToPng(
  canvas: HTMLCanvasElement,
  filename: string,
): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Failed to encode wallpaper canvas to PNG blob."));
        return;
      }

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      try {
        anchor.click();
      } finally {
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
      }

      resolve(blob.size);
    }, "image/png");
  });
}
