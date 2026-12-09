import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ThemeProvider } from "@common-thread/ui";
import { AudioPlayerProvider } from "@/lib/audio";
import { AuthProvider } from "@/lib/auth";
import { StudioProvider } from "@/lib/studio";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Common Thread — Primary-Source Research Hubs",
    template: "%s · Common Thread",
  },
  description:
    "Primary-source timelines, luminous radial hub graphs, word-level comparisons, grounded search, and guaranteed right of reply.",
  openGraph: {
    title: "Common Thread — Primary-Source Research Hubs",
    description:
      "The record is the product. Explore primary-source hubs, timelines, word-level comparisons, and guaranteed right of reply.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-surface="reading"
      data-immersive-graph="true"
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fira+Sans:wght@400;500;600;700;800&family=Gelasio:ital,wght@0,400;0,600;0,700;1,400&display=swap"
        />
      </head>
      <body>
        <ThemeProvider
          defaultMode="system"
          defaultImmersiveGraph={true}
          defaultSurface="reading"
        >
          <AuthProvider>
            <AudioPlayerProvider>
              <StudioProvider>
                <AppShell>{children}</AppShell>
              </StudioProvider>
            </AudioPlayerProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
