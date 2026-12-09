import React from "react";
import { HubEditorClient } from "@/components/authoring/HubEditorClient";

export default function AuthorHubPage({
  params,
}: {
  params: { id: string };
}) {
  return <HubEditorClient hubId={params.id} />;
}
