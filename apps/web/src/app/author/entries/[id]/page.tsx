import React from "react";
import { EntryEditorClient } from "@/components/authoring/EntryEditorClient";

export default function AuthorEntryPage({
  params,
}: {
  params: { id: string };
}) {
  return <EntryEditorClient entryId={params.id} />;
}
