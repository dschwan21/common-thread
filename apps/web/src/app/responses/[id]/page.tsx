import React from "react";
import type { Metadata } from "next";
import { ResponseViewClient } from "@/components/response/ResponseViewClient";

export const metadata: Metadata = {
  title: "Response",
  description:
    "Anchored primary-source response with guaranteed non-hideable Author's Reply Flag.",
};

export default function ResponsePage({ params }: { params: { id: string } }) {
  return <ResponseViewClient responseId={params.id} />;
}
