import type {
  ActorContext,
  CommonThreadRepository,
  SearchHit,
  SearchMode,
  SearchResponse,
} from "@common-thread/schema";

export interface SearchEngineOptions {
  query: string;
  scope?: { spaceId?: string; hubId?: string; threadId?: string };
  mode?: SearchMode;
  limit?: number;
}

/**
 * Principle 1: The record is the product.
 * Grounded lexical search shell returning direct pointers to entries, passages,
 * and notes visible to the requesting actor (enforcing draft RLS rules).
 */
export function searchRecords(
  repo: CommonThreadRepository,
  actor: ActorContext,
  options: SearchEngineOptions
): SearchResponse {
  const snapshot = repo.getSnapshot();
  const terms = options.query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9-]/g, ""))
    .filter((t) => t.length >= 2);
  const limit = options.limit ?? 20;

  const hits: SearchHit[] = [];

  for (const entry of snapshot.entries) {
    if (entry.deleted_at !== null) continue;
    if (options.scope?.spaceId && entry.space_id !== options.scope.spaceId) {
      continue;
    }
    const thread = entry.thread_id
      ? snapshot.threads.find(
          (t) => t.id === entry.thread_id && t.deleted_at === null
        )
      : null;
    const hub = thread
      ? snapshot.hubs.find((h) => h.id === thread.hub_id && h.deleted_at === null)
      : null;

    if (options.scope?.hubId && hub?.id !== options.scope.hubId) continue;
    if (options.scope?.threadId && thread?.id !== options.scope.threadId) continue;

    // Enforce draft visibility (Acceptance Test L1)
    const isMember = repo.isSpaceMember(entry.space_id, actor.userId);
    if (!isMember) {
      if (!thread || thread.visibility !== "public") continue;
      if (!hub || hub.visibility !== "public") continue;
    }

    const version = entry.current_version_id
      ? snapshot.entry_versions.find((v) => v.id === entry.current_version_id)
      : null;
    const haystack = `${entry.title} ${entry.source_name} ${version?.body ?? ""}`.toLowerCase();
    const score = terms.reduce(
      (acc, term) => (haystack.includes(term) ? acc + 1 : acc),
      0
    );
    if (score > 0) {
      hits.push({
        ref_type: "entry",
        ref_id: entry.id,
        space_id: entry.space_id,
        hub_id: hub?.id ?? null,
        thread_id: thread?.id ?? null,
        title: entry.title,
        snippet: (version?.body ?? entry.title).slice(0, 240),
        voice: "source",
        score: score / Math.max(1, terms.length),
        source_date: entry.source_date,
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const modeUsed = options.mode === "question" ? "question" : "lexical";

  return {
    query: options.query,
    mode_used: modeUsed,
    hits: hits.slice(0, limit),
    pointers_summary:
      hits.length > 0
        ? `Found ${Math.min(hits.length, limit)} grounded record pointer(s) matching "${options.query}".`
        : `No primary-source records matched "${options.query}".`,
  };
}
