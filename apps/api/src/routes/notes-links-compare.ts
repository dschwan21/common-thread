import type { FastifyInstance } from "fastify";
import {
  createLinkRequestSchema,
  createNoteRequestSchema,
  RepositoryError,
  updateNoteRequestSchema,
  type ActorContext,
  type Entry,
  type EntryVersion,
  type Passage,
} from "@common-thread/schema";
import { diffWords, formatElapsedTime } from "@common-thread/diff";
import { suggestDisagreementLinksForThread } from "@common-thread/search";
import {
  resolveActor,
  withIdempotency,
  type ApiContext,
} from "../context.js";

interface ResolvedCompareTarget {
  ref_type: "entry" | "passage" | "version";
  ref_id: string;
  entry: Entry;
  version: EntryVersion;
  passage: Passage | null;
  text: string;
  date: string | null;
  thread_id: string | null;
  thread_title: string | null;
}

function resolveCompareRef(
  ctx: ApiContext,
  rawRef: string,
  actor: ActorContext
): ResolvedCompareTarget | null {
  const snapshot = ctx.repo.getSnapshot();
  let explicitKind: "entry" | "passage" | "version" | null = null;
  let id = rawRef.trim();

  const colonIdx = id.indexOf(":");
  if (colonIdx > 0) {
    const prefix = id.slice(0, colonIdx).toLowerCase();
    const rest = id.slice(colonIdx + 1);
    if (prefix === "entry" || prefix === "passage" || prefix === "version") {
      explicitKind = prefix;
      id = rest;
    }
  }

  // 1. Try passage
  if (!explicitKind || explicitKind === "passage") {
    const passage = ctx.repo.getPassage(id, actor);
    if (passage) {
      const version = snapshot.entry_versions.find(
        (v) => v.id === passage.entry_version_id
      );
      const entryRes = version ? ctx.repo.getEntry(version.entry_id, actor) : null;
      if (!version || !entryRes) return null;
      const thread = entryRes.entry.thread_id
        ? snapshot.threads.find((t) => t.id === entryRes.entry.thread_id)
        : null;
      return {
        ref_type: "passage",
        ref_id: passage.id,
        entry: entryRes.entry,
        version,
        passage,
        text: passage.text,
        date: entryRes.entry.source_date ?? entryRes.entry.event_date,
        thread_id: thread?.id ?? null,
        thread_title: thread?.title ?? null,
      };
    }
  }

  // 2. Try entry
  if (!explicitKind || explicitKind === "entry") {
    const entryRes = ctx.repo.getEntry(id, actor);
    if (entryRes && entryRes.current_version) {
      const thread = entryRes.entry.thread_id
        ? snapshot.threads.find((t) => t.id === entryRes.entry.thread_id)
        : null;
      return {
        ref_type: "entry",
        ref_id: entryRes.entry.id,
        entry: entryRes.entry,
        version: entryRes.current_version,
        passage: null,
        text: entryRes.current_version.body,
        date: entryRes.entry.source_date ?? entryRes.entry.event_date,
        thread_id: thread?.id ?? null,
        thread_title: thread?.title ?? null,
      };
    }
  }

  // 3. Try entry_version (supports edit-history diffs!)
  if (!explicitKind || explicitKind === "version") {
    const version = snapshot.entry_versions.find((v) => v.id === id);
    if (version) {
      const entryRes = ctx.repo.getEntry(version.entry_id, actor);
      if (!entryRes) return null;
      const thread = entryRes.entry.thread_id
        ? snapshot.threads.find((t) => t.id === entryRes.entry.thread_id)
        : null;
      return {
        ref_type: "version",
        ref_id: version.id,
        entry: entryRes.entry,
        version,
        passage: null,
        text: version.body,
        date: version.created_at.slice(0, 10),
        thread_id: thread?.id ?? null,
        thread_title: thread?.title ?? null,
      };
    }
  }

  return null;
}

export function registerNotesLinksCompareRoutes(
  app: FastifyInstance,
  ctx: ApiContext
) {
  // --- Notes ---
  app.post("/v1/notes", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = createNoteRequestSchema.parse(req.body);
    return withIdempotency(ctx, req, reply, async () => {
      const note = ctx.repo.createNote(input, actor);
      return { statusCode: 201, body: note };
    });
  });

  app.patch<{ Params: { id: string } }>(
    "/v1/notes/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const patch = updateNoteRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const note = ctx.repo.updateNote(req.params.id, patch, actor);
        return { statusCode: 200, body: note };
      });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/v1/notes/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      ctx.repo.deleteNote(req.params.id, actor);
      return reply.status(204).send();
    }
  );

  // --- Links ---
  app.post("/v1/links", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = createLinkRequestSchema.parse(req.body);
    return withIdempotency(ctx, req, reply, async () => {
      const link = ctx.repo.createLink(input, actor);
      return { statusCode: 201, body: link };
    });
  });

  app.delete<{ Params: { id: string } }>(
    "/v1/links/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      ctx.repo.deleteLink(req.params.id, actor);
      return reply.status(204).send();
    }
  );

  app.get<{ Querystring: { thread?: string } }>(
    "/v1/links/suggestions",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const threadId = req.query.thread;
      if (!threadId) {
        throw new RepositoryError(
          "INVALID_QUERY",
          "Query parameter 'thread' is required.",
          400
        );
      }
      const detail = ctx.repo.getThreadDetail(threadId, actor);
      if (!detail) {
        throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
      }

      const rawCandidates = suggestDisagreementLinksForThread(
        ctx.repo,
        threadId,
        actor
      );
      const suggestions = rawCandidates.map((c) => {
        const elapsed =
          c.olderDate && c.newerDate
            ? formatElapsedTime(c.olderDate, c.newerDate)
            : "Different dates";
        return {
          from_ref_type: c.fromRefType,
          from_ref_id: c.fromRefId,
          to_ref_type: c.toRefType,
          to_ref_id: c.toRefId,
          label: `Potential stance shift (${elapsed})`,
          marker: c.label,
          confidence: c.confidence,
          reason: c.reason,
        };
      });

      return reply.send({ thread_id: threadId, suggestions });
    }
  );

  // --- Compare ---
  app.get<{ Querystring: { a?: string; b?: string } }>(
    "/v1/compare",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const refA = req.query.a;
      const refB = req.query.b;
      if (!refA || !refB) {
        throw new RepositoryError(
          "INVALID_QUERY",
          "Query parameters 'a' and 'b' are both required.",
          400
        );
      }

      const sideA = resolveCompareRef(ctx, refA, actor);
      const sideB = resolveCompareRef(ctx, refB, actor);

      // Strict RLS: BOTH endpoints must be visible to the current viewer
      if (!sideA || !sideB) {
        throw new RepositoryError(
          "NOT_FOUND",
          "One or both compared references could not be found or are not visible.",
          404
        );
      }

      // Chronologically order older vs newer (by date, or by version_no for same-entry version diff)
      let older = sideA;
      let newer = sideB;
      if (
        sideA.entry.id === sideB.entry.id &&
        sideA.version.version_no > sideB.version.version_no
      ) {
        older = sideB;
        newer = sideA;
      } else if (sideA.date && sideB.date && sideA.date > sideB.date) {
        older = sideB;
        newer = sideA;
      }

      const diff = diffWords(older.text, newer.text);
      const elapsed_label =
        older.date && newer.date
          ? formatElapsedTime(older.date, newer.date)
          : older.entry.id === newer.entry.id
            ? `v${older.version.version_no} → v${newer.version.version_no}`
            : "Undated";

      return reply.send({
        older,
        newer,
        elapsed_label,
        diff,
      });
    }
  );
}
