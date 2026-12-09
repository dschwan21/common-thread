import React, { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { LoadingState } from "@common-thread/ui";
import { ThreadViewClient } from "@/components/thread/ThreadViewClient";

export const metadata: Metadata = {
  title: "Embedded Thread",
  description: "Primary-source Common Thread embed.",
};

export default function EmbedThreadPage({
  params,
}: {
  params: { id: string };
}) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--surface-0)" }}>
      <Suspense
        fallback={
          <div style={{ padding: 20 }}>
            <LoadingState label="Loading embedded thread" lines={4} />
          </div>
        }
      >
        <ThreadViewClient threadId={params.id} embed={true} />
      </Suspense>
      <footer
        style={{
          padding: "10px 18px",
          borderTop: "1px solid var(--line)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "12px",
          color: "var(--ink-muted)",
        }}
      >
        <span>Common Thread · Primary-source record</span>
        <Link
          href={`/threads/${params.id}`}
          target="_blank"
          rel="noreferrer"
          style={{ fontWeight: 700, textDecoration: "underline" }}
        >
          Open full thread ↗
        </Link>
      </footer>
    </div>
  );
}
