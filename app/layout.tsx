import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Poko Dashboard",
  description: "Dual-screen OpenClaw dashboard demo with a pixel office and Pokemon-inspired bot UI.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
