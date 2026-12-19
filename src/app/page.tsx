import type { Metadata } from "next";
import { AetherExperience } from "@/components/AetherExperience";
import { resolveOgPresetMeta } from "@/lib/ogPresetMeta";
import { PRESET_QUERY_PARAM } from "@/lib/presetCodec";

interface HomePageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({
  searchParams,
}: HomePageProps): Promise<Metadata> {
  const params = await searchParams;
  const meta = resolveOgPresetMeta(params[PRESET_QUERY_PARAM]);
  if (!meta.isPreset) {
    return {};
  }

  const ogImageUrl = `/api/og?${PRESET_QUERY_PARAM}=${encodeURIComponent(meta.token)}`;

  return {
    title: meta.title,
    description: meta.description,
    openGraph: {
      title: meta.title,
      description: meta.description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: meta.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: meta.title,
      description: meta.description,
      images: [ogImageUrl],
    },
  };
}

export default function HomePage() {
  return <AetherExperience />;
}
