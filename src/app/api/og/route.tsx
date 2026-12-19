import { ImageResponse } from "next/og";
import { renderDefaultOgCard, renderPresetOgCard } from "@/lib/ogCardLayout";
import { resolveOgPresetMeta } from "@/lib/ogPresetMeta";
import { PRESET_QUERY_PARAM } from "@/lib/presetCodec";

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const meta = resolveOgPresetMeta(searchParams.get(PRESET_QUERY_PARAM));

  return new ImageResponse(
    meta.isPreset ? renderPresetOgCard(meta) : renderDefaultOgCard(),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control":
          "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
