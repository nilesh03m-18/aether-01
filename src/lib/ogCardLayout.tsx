/**
 * Satori-safe Flexbox-only 1200×630 OpenGraph card builders for next/og.
 * Strictly zero CSS `grid`, zero `backdropFilter`, zero bundled fonts/assets,
 * and zero red/orange accents.
 */

import type { ReactElement } from "react";
import {
  MATERIAL_OG_PALETTES,
  type SharedOgPresetMeta,
} from "@/lib/ogPresetMeta";
import { MATERIAL_ORDER } from "@/scene/materialPresets";

const FONT_FAMILY = "Inter, system-ui, -apple-system, sans-serif";

const FEATURE_BADGES = [
  "WEBGPU + TSL",
  "LIVE AUDIO FFT",
  "EXPORT .GLB",
  "4K WALLPAPER",
] as const;

export function renderDefaultOgCard(): ReactElement {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#050608",
        backgroundImage:
          "radial-gradient(circle at 50% 42%, rgba(125, 211, 252, 0.16) 0%, rgba(148, 163, 184, 0.08) 32%, rgba(5, 6, 8, 1) 74%)",
        fontFamily: FONT_FAMILY,
        color: "#F4F7FB",
        padding: "40px",
      }}
    >
      {/* Subtle outer containment halo ring */}
      <div
        style={{
          position: "absolute",
          width: "820px",
          height: "420px",
          borderRadius: "9999px",
          border: "1px solid rgba(226, 232, 240, 0.06)",
          display: "flex",
        }}
      />

      {/* Frosted Liquid Glass card frame */}
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          borderRadius: "36px",
          border: "1px solid rgba(255, 255, 255, 0.16)",
          backgroundImage:
            "linear-gradient(180deg, rgba(255, 255, 255, 0.09) 0%, rgba(18, 22, 29, 0.62) 34%, rgba(10, 13, 18, 0.84) 100%)",
          boxShadow: "0 24px 80px rgba(0, 0, 0, 0.65)",
          padding: "44px 56px",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Top specular glass rim line */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: "8%",
            right: "8%",
            height: "1px",
            backgroundImage:
              "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.52) 50%, rgba(255,255,255,0) 100%)",
            display: "flex",
          }}
        />

        {/* Top bar */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              borderRadius: "9999px",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              padding: "10px 20px",
              fontSize: "14px",
              letterSpacing: "0.22em",
              color: "rgba(244, 247, 251, 0.92)",
            }}
          >
            <div
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "9999px",
                backgroundColor: "#7DD3FC",
                marginRight: "12px",
                boxShadow: "0 0 12px rgba(125, 211, 252, 0.9)",
                display: "flex",
              }}
            />
            <span style={{ display: "flex" }}>STUDIO EDITION</span>
          </div>

          <div
            style={{
              display: "flex",
              fontSize: "13px",
              letterSpacing: "0.24em",
              color: "rgba(226, 232, 240, 0.56)",
            }}
          >
            PRECISION GIMBAL · ZERO ASSETS
          </div>
        </div>

        {/* Center hero title + 4 material orbs */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            marginTop: "6px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "76px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              color: "#F8FAFC",
              lineHeight: 1.05,
            }}
          >
            AETHER // 01
          </div>

          <div
            style={{
              display: "flex",
              fontSize: "19px",
              fontWeight: 400,
              letterSpacing: "0.28em",
              color: "rgba(226, 232, 240, 0.68)",
              marginTop: "16px",
            }}
          >
            LIQUID-METAL FERROFLUID &amp; SOUND SCULPTOR
          </div>

          {/* 4 luminous material orbs */}
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              marginTop: "42px",
            }}
          >
            {MATERIAL_ORDER.map((id, idx) => {
              const palette = MATERIAL_OG_PALETTES[id];
              return (
                <div
                  key={id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    marginLeft: idx === 0 ? "0px" : "44px",
                  }}
                >
                  <div
                    style={{
                      width: "76px",
                      height: "76px",
                      borderRadius: "9999px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: `1px solid ${palette.rimBorder}`,
                      backgroundImage: palette.orbCore,
                      boxShadow: palette.orbGlow,
                    }}
                  />
                  <div
                    style={{
                      display: "flex",
                      marginTop: "12px",
                      fontSize: "11px",
                      fontWeight: 600,
                      letterSpacing: "0.22em",
                      color: "rgba(226, 232, 240, 0.66)",
                    }}
                  >
                    {palette.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom capability badges */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
          }}
        >
          {FEATURE_BADGES.map((badge, idx) => (
            <div
              key={badge}
              style={{
                display: "flex",
                borderRadius: "9999px",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                padding: "9px 18px",
                fontSize: "12px",
                fontWeight: 600,
                letterSpacing: "0.18em",
                color: "rgba(241, 245, 249, 0.78)",
                marginLeft: idx === 0 ? "0px" : "14px",
              }}
            >
              {badge}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function renderPresetOgCard(meta: SharedOgPresetMeta): ReactElement {
  const { palette } = meta;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#050608",
        backgroundImage: palette.halo,
        fontFamily: FONT_FAMILY,
        color: "#F4F7FB",
        padding: "40px",
      }}
    >
      {/* Frosted Liquid Glass card frame */}
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          borderRadius: "36px",
          border: `1px solid ${palette.rimBorder}`,
          backgroundImage:
            "linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(18, 22, 29, 0.62) 38%, rgba(10, 13, 18, 0.86) 100%)",
          boxShadow: "0 24px 80px rgba(0, 0, 0, 0.68)",
          padding: "44px 56px",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Top specular glass rim line */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: "8%",
            right: "8%",
            height: "1px",
            backgroundImage:
              "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.58) 50%, rgba(255,255,255,0) 100%)",
            display: "flex",
          }}
        />

        {/* Top Bar */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              borderRadius: "9999px",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              padding: "10px 20px",
              fontSize: "14px",
              letterSpacing: "0.20em",
              color: "rgba(244, 247, 251, 0.92)",
            }}
          >
            <div
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "9999px",
                backgroundColor: palette.dotColor,
                marginRight: "12px",
                boxShadow: `0 0 12px ${palette.dotColor}`,
                display: "flex",
              }}
            />
            <span style={{ display: "flex" }}>AETHER // 01 · SHARED PRESET</span>
          </div>

          <div
            style={{
              display: "flex",
              borderRadius: "9999px",
              border: `1px solid ${palette.rimBorder}`,
              backgroundColor: palette.pillTint,
              padding: "8px 18px",
              fontSize: "13px",
              fontWeight: 600,
              letterSpacing: "0.22em",
              color: "#F8FAFC",
            }}
          >
            {meta.stateLabel}
          </div>
        </div>

        {/* Main Split Row */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          {/* Left: Material Title + Telemetry Pills */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              justifyContent: "center",
              width: "62%",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: "14px",
                letterSpacing: "0.28em",
                color: "rgba(226, 232, 240, 0.58)",
                marginBottom: "10px",
              }}
            >
              ACTIVE MATERIAL
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "84px",
                fontWeight: 700,
                letterSpacing: "0.10em",
                color: "#F8FAFC",
                lineHeight: 1.0,
              }}
            >
              {meta.materialLabel}
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "17px",
                letterSpacing: "0.24em",
                color: "rgba(226, 232, 240, 0.64)",
                marginTop: "14px",
              }}
            >
              LIQUID-METAL FERROFLUID SCULPTURE
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                marginTop: "36px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  borderRadius: "20px",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  padding: "14px 24px",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    fontSize: "11px",
                    letterSpacing: "0.20em",
                    color: "rgba(226, 232, 240, 0.52)",
                  }}
                >
                  DIPOLE FLUX
                </span>
                <span
                  style={{
                    display: "flex",
                    fontSize: "26px",
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: "#F8FAFC",
                    marginTop: "4px",
                  }}
                >
                  {meta.dipoleTeslaFormatted}
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  borderRadius: "20px",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  padding: "14px 24px",
                  marginLeft: "16px",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    fontSize: "11px",
                    letterSpacing: "0.20em",
                    color: "rgba(226, 232, 240, 0.52)",
                  }}
                >
                  PEAK RESONANCE
                </span>
                <span
                  style={{
                    display: "flex",
                    fontSize: "26px",
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: "#F8FAFC",
                    marginTop: "4px",
                  }}
                >
                  {meta.peakHzFormatted}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Focal Liquid-Metal Sphere inside Containment Ring */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "36%",
              height: "300px",
              position: "relative",
            }}
          >
            <div
              style={{
                position: "absolute",
                width: "296px",
                height: "296px",
                borderRadius: "9999px",
                border: `1px solid ${palette.rimBorder}`,
                display: "flex",
              }}
            />
            <div
              style={{
                position: "absolute",
                width: "248px",
                height: "248px",
                borderRadius: "9999px",
                border: "1px solid rgba(255, 255, 255, 0.10)",
                display: "flex",
              }}
            />
            <div
              style={{
                width: "190px",
                height: "190px",
                borderRadius: "9999px",
                border: `1px solid ${palette.rimBorder}`,
                backgroundImage: palette.orbCore,
                boxShadow: palette.orbGlow,
                display: "flex",
              }}
            />
          </div>
        </div>

        {/* Bottom Strip */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
            paddingTop: "18px",
          }}
        >
          <span
            style={{
              display: "flex",
              fontSize: "12px",
              letterSpacing: "0.22em",
              color: "rgba(226, 232, 240, 0.56)",
            }}
          >
            WEBGPU + TSL · LIVE AUDIO FFT · EXPORT .GLB · 4K PNG
          </span>
          <span
            style={{
              display: "flex",
              fontSize: "12px",
              letterSpacing: "0.20em",
              color: "rgba(226, 232, 240, 0.44)",
            }}
          >
            OPEN TO SCULPT
          </span>
        </div>
      </div>
    </div>
  );
}
