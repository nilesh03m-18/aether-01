import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { getSiteLabel, getSiteUrl } from "@/lib/siteConfig";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const siteUrl = getSiteUrl();
const siteLabel = getSiteLabel();
const defaultTitle = "AETHER // 01 — Ferrofluid & Sound Sculptor";
const defaultDescription =
  "Interactive WebGPU & TSL liquid-metal ferrofluid sculpture inside a precision dual-gimbal containment ring with live audio FFT, .GLB baking, and 4K wallpapers.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: siteLabel,
  title: defaultTitle,
  description: defaultDescription,
  keywords: [
    "WebGPU",
    "Three.js",
    "TSL",
    "Ferrofluid",
    "Audio Reactive",
    "GLB Exporter",
    "Generative Art",
    "AETHER 01",
  ],
  openGraph: {
    type: "website",
    siteName: siteLabel,
    url: "/",
    title: defaultTitle,
    description: defaultDescription,
  },
  twitter: {
    card: "summary_large_image",
    title: defaultTitle,
    description: defaultDescription,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="bg-[#050608] text-[#F4F7FB] antialiased overflow-hidden select-none">
        {children}
      </body>
    </html>
  );
}
