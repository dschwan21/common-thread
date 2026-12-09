import React, { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@common-thread/ui";
import { CompareViewClient } from "@/components/compare/CompareViewClient";

export const metadata: Metadata = {
  title: "Compare",
  description:
    "Side-by-side chronological word-level comparison of primary sources.",
};

export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <div style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 24px" }}>
          <LoadingState label="Loading comparison" lines={4} />
        </div>
      }
    >
      <CompareViewClient />
    </Suspense>
  );
}
