import React from "react";
import type { Metadata } from "next";
import { SpaceProfileClient } from "@/components/profile/SpaceProfileClient";

export function generateMetadata({
  params,
}: {
  params: { handle: string };
}): Metadata {
  return {
    title: `@${params.handle}`,
    description: `Primary-source research hubs and public activity from @${params.handle} on Common Thread.`,
  };
}

export default function SpaceProfilePage({
  params,
}: {
  params: { handle: string };
}) {
  return <SpaceProfileClient handle={params.handle} />;
}
