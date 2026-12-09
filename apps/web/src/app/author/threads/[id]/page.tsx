import React from "react";
import { ThreadEditorClient } from "@/components/authoring/ThreadEditorClient";

export default function AuthorThreadPage({
  params,
}: {
  params: { id: string };
}) {
  return <ThreadEditorClient threadId={params.id} />;
}
