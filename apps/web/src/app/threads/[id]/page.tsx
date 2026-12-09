import React, { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@common-thread/ui";
import { ThreadViewClient } from "@/components/thread/ThreadViewClient";

export const metadata: Metadata = {
  title: "Thread",
  description:
    "Chronological primary-source thread with Line, Reader, and Sources views.",
};

export default function ThreadPage({ params }: { params: { id: string } }) {
  return (
    <Suspense
      fallback={
        <div style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 24px" }}>
          <LoadingState label="Loading thread" lines={5} />
        </div>
      }
    >
      <ThreadViewClient threadId={params.id} />
    </Suspense>
  );
}
