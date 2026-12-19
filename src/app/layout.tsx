import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AETHER // 01 — Ferrofluid & Sound Sculptor",
  description:
    "Interactive WebGPU & TSL liquid-metal ferrofluid sculpture inside a precision dual-gimbal containment ring.",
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
