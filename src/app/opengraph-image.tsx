import { ImageResponse } from "next/og";
import { renderDefaultOgCard } from "@/lib/ogCardLayout";

export const alt = "AETHER // 01 — Liquid-Metal Ferrofluid & Sound Sculptor";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(renderDefaultOgCard(), {
    ...size,
  });
}
