import React from "react";
import { HubScreenClient } from "@/components/hub/HubScreenClient";

export default function HubPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { stress?: string };
}) {
  return (
    <HubScreenClient hubId={params.id} stressParam={searchParams?.stress} />
  );
}
