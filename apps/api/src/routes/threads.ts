import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  createThreadRequestSchema,
  createThreadSectionRequestSchema,
  entryKindSchema,
  RepositoryError,
  updateThreadRequestSchema,
} from "@common-thread/schema";
import {
  resolveActor,
  sendWithEtag,
  withIdempotency,
  type ApiContext,
} from "../context.js";

const publishBodySchema = z
  .object({
    skip_checklist_reason: z.string().min(3).max(500).optional(),
  })
  .optional();

const importBodySchema = z.object({
  format: z.enum(["csv", "markdown"]),
  content: z.string().min(1),
});

function parseCsvRows(csv: string): Array<Record<string, string>> {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const cols: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cols.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    return cols;
  };

  const headers = splitLine(lines[0]!).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = vals[i] ?? "";
    });
    return row;
  });
}

function parseMarkdownEntries(md: string): Array<{
  title: string;
  source_name: string;
  source_date: string | null;
  source_url: string | null;
  body: string;
}> {
  const sections = md.split(/^##\s+/m).filter((s) => s.trim().length > 0);
  return sections.map((sec) => {
    const lines = sec.split(/\r?\n/);
    const title = (lines[0] ?? "Imported Entry").trim();
    let source_name = "Imported Markdown";
    let source_date: string | null = null;
    let source_url: string | null = null;
    const bodyLines: string[] = [];

    for (const line of lines.slice(1)) {
      const trimmed = line.trim();
      const sourceMatch = trimmed.match(/^-\s*source:\s*(.+)$/i);
      const dateMatch = trimmed.match(/^-\s*date:\s*(\d{4}-\d{2}-\d{2})$/i);
      const urlMatch = trimmed.match(/^-\s*url:\s*(https?:\/\/\S+)$/i);
      if (sourceMatch) {
        source_name = sourceMatch[1]!.trim();
      } else if (dateMatch) {
        source_date = dateMatch[1]!;
      } else if (urlMatch) {
        source_url = urlMatch[1]!;
      } else if (trimmed.length > 0) {
        bodyLines.push(line);
      }
    }

    return {
      title,
      source_name,
      source_date,
      source_url,
      body: bodyLines.join("\n").trim() || title,
    };
  });
}

export function registerThreadRoutes(app: FastifyInstance, ctx: ApiContext) {
  app.get<{ Params: { id: string } }>(
    "/v1/threads/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const detail = ctx.repo.getThreadDetail(req.params.id, actor);
      if (!detail) {
        throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
      }
      const isMember = ctx.repo.isSpaceMember(detail.space.id, actor.userId);
      // Redact withdrawn entry bodies for non-members (preserve metadata & response snapshots)
      const sanitizedEntries = detail.entries.map((item) => {
        if (item.entry.withdrawn_at && !isMember) {
          return {
            ...item,
            current_version: item.current_version
              ? {
                  ...item.current_version,
                  body: "Source withdrawn",
                  context_before: null,
                  context_after: null,
                  transcript: null,
                }
              : null,
          };
        }
        return item;
      });
      const payload = { ...detail, entries: sanitizedEntries };
      const isPublic = detail.thread.visibility === "public" && !isMember;
      return sendWithEtag(req, reply, payload, isPublic);
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/hubs/:id/threads",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = createThreadRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const thread = ctx.repo.createThread(req.params.id, input, actor);
        return { statusCode: 201, body: thread };
      });
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/v1/threads/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const patch = updateThreadRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const thread = ctx.repo.updateThread(req.params.id, patch, actor);
        return { statusCode: 200, body: thread };
      });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/threads/:id/publish",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const body = publishBodySchema.parse(req.body);
      const detail = ctx.repo.getThreadDetail(req.params.id, actor);
      if (!detail) {
        throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
      }

      // Publish checklist verification
      const checklistErrors: Array<{ check: string; message: string }> = [];
      if (!detail.thread.summary.trim()) {
        checklistErrors.push({
          check: "summary",
          message: "Thread summary should describe the scope of the record.",
        });
      }
      if (detail.entries.length === 0) {
        checklistErrors.push({
          check: "entries",
          message: "Thread must contain at least one primary-source entry.",
        });
      }
      const missingSource = detail.entries.filter(
        (e) => !e.entry.source_name.trim()
      );
      if (missingSource.length > 0) {
        checklistErrors.push({
          check: "sources",
          message: `${missingSource.length} entry(s) are missing a source_name.`,
        });
      }

      if (checklistErrors.length > 0 && !body?.skip_checklist_reason) {
        throw new RepositoryError(
          "PUBLISH_CHECKLIST_FAILED",
          "Publish checklist has unmet items. Resolve them or supply skip_checklist_reason.",
          422,
          { checklist: checklistErrors }
        );
      }

      const published = ctx.repo.publishThread(req.params.id, actor);
      return reply.send({
        thread: published,
        checklist_skipped: checklistErrors.length > 0,
        skip_checklist_reason: body?.skip_checklist_reason ?? null,
      });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/threads/:id/unpublish",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const thread = ctx.repo.unpublishThread(req.params.id, actor);
      return reply.send({ thread });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/threads/:id/sections",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = createThreadSectionRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const section = ctx.repo.createThreadSection(req.params.id, input, actor);
        return { statusCode: 201, body: section };
      });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/threads/:id/import",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const detail = ctx.repo.getThreadDetail(req.params.id, actor);
      if (!detail) {
        throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
      }
      const { format, content } = importBodySchema.parse(req.body);
      const imported = [];

      if (format === "csv") {
        const rows = parseCsvRows(content);
        for (const row of rows) {
          const parsedKind = entryKindSchema.safeParse(row.kind || "document");
          const result = ctx.repo.createEntry(
            {
              space_id: detail.space.id,
              thread_id: detail.thread.id,
              kind: parsedKind.success ? parsedKind.data : "document",
              title: row.title || "Imported Entry",
              source_name: row.source_name || "CSV Import",
              source_url: row.source_url || null,
              source_date: row.source_date || null,
              event_date: row.event_date || null,
              content_rights: "public_record",
              body: row.body || row.title || "",
              edit_note: "Imported via CSV",
            },
            actor
          );
          imported.push(result.entry);
        }
      } else {
        const items = parseMarkdownEntries(content);
        for (const item of items) {
          const result = ctx.repo.createEntry(
            {
              space_id: detail.space.id,
              thread_id: detail.thread.id,
              kind: "document",
              title: item.title,
              source_name: item.source_name,
              source_url: item.source_url,
              source_date: item.source_date,
              content_rights: "public_record",
              body: item.body,
              edit_note: "Imported via Markdown",
            },
            actor
          );
          imported.push(result.entry);
        }
      }

      return reply.status(201).send({
        imported_count: imported.length,
        entries: imported,
      });
    }
  );
}
