import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Common Thread — Primary-Source Research Hubs",
  description:
    "Primary-source timelines, radial hub graphs, word-level comparisons, and guaranteed right of reply.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
