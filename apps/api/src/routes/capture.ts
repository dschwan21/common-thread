import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  captureTextRequestSchema,
  captureUrlRequestSchema,
  contentRightsSchema,
  cropBoxSchema,
  entryKindSchema,
  fileInboxEntryRequestSchema,
  isoDateSchema,
  mediaKindSchema,
  RepositoryError,
  uuidSchema,
} from "@common-thread/schema";
import {
  resolveActor,
  withIdempotency,
  type ApiContext,
} from "../context.js";

const flexibleUploadSchema = z.object({
  space_id: uuidSchema,
  kind: entryKindSchema.default("audio"),
  media_kind: mediaKindSchema.default("audio"),
  title: z.string().min(1).max(240),
  source_name: z.string().min(1).max(200),
  source_url: z.string().url().nullable().optional(),
  source_date: isoDateSchema.nullable().optional(),
  content_rights: contentRightsSchema.default("public_record"),
  storage_key: z.string().min(1).optional(),
  filename: z.string().min(1).optional(),
  mime: z.string().min(1).default("audio/mpeg"),
  checksum: z.string().min(1).optional(),
  data_base64: z.string().optional(),
  duration_s: z.number().min(0).nullable().optional(),
  body: z.string().optional(),
  thread_id: uuidSchema.nullable().optional(),
});

const flexibleBookPhotoSchema = z.object({
  space_id: uuidSchema,
  title: z.string().min(1).max(240),
  source_name: z.string().min(1).max(200),
  source_url: z.string().url(),
  source_date: isoDateSchema.nullable().optional(),
  storage_key: z.string().min(1).optional(),
  data_base64: z.string().optional(),
  mime: z.string().default("image/jpeg"),
  checksum: z.string().min(1).optional(),
  prompt: z.string().max(400).optional(),
  instruction: z.string().max(400).optional(),
  crop_box: cropBoxSchema.optional(),
  extracted_quote: z.string().optional(),
  context_before: z.string().nullable().optional(),
  context_after: z.string().nullable().optional(),
  thread_id: uuidSchema.nullable().optional(),
});

export function registerCaptureRoutes(app: FastifyInstance, ctx: ApiContext) {
  app.post("/v1/capture/url", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = captureUrlRequestSchema.parse(req.body);
    return withIdempotency(ctx, req, reply, async () => {
      const extracted = await ctx.providers.linkExtractor.extract({
        url: input.url,
        content_rights: input.content_rights,
        preferredExcerpt: input.excerpt,
        context_before: input.context_before,
        context_after: input.context_after,
        offlineFallback: true,
      });

      const result = ctx.repo.createEntry(
        {
          space_id: input.space_id,
          thread_id: input.thread_id ?? null,
          kind: "article",
          title: input.title ?? extracted.title,
          source_name: input.source_name ?? extracted.source_name,
          source_url: extracted.canonical_url,
          source_date:
            input.source_date ??
            extracted.published_date ??
            new Date().toISOString().slice(0, 10),
          content_rights: input.content_rights,
          body: input.excerpt ?? extracted.excerpt,
          context_before: input.context_before ?? extracted.context_before,
          context_after: input.context_after ?? extracted.context_after,
          edit_note: "Captured from URL",
        },
        actor
      );
      return {
        statusCode: 201,
        body: {
          ...result,
          extraction: {
            mode: extracted.extraction_mode,
            fair_use_truncated: extracted.fair_use_truncated,
            warnings: extracted.warnings,
          },
        },
      };
    });
  });

  app.post("/v1/capture/upload", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = flexibleUploadSchema.parse(req.body);
    return withIdempotency(ctx, req, reply, async () => {
      const bytes = input.data_base64
        ? Buffer.from(input.data_base64, "base64")
        : Buffer.from(input.body ?? input.title, "utf8");
      const checksum =
        input.checksum ??
        `sha256:${createHash("sha256").update(bytes).digest("hex").slice(0, 24)}`;
      const storageKey =
        input.storage_key ??
        `media/${input.space_id}/${Date.now()}-${input.filename ?? "upload.bin"}`;

      await ctx.providers.storage.put(storageKey, bytes, input.mime);
      ctx.mediaBlobs.set(storageKey, { bytes, mime: input.mime });

      // Auto-transcribe audio/video via @common-thread/providers transcription hook
      let transcript = null;
      if (input.media_kind === "audio" || input.media_kind === "video") {
        transcript = await ctx.providers.transcription.transcribe({
          storage_key: storageKey,
          mime: input.mime,
        });
      }

      const bodyText =
        input.body && input.body.trim().length > 0
          ? input.body
          : transcript
            ? transcript.map((s) => s.text).join(" ")
            : `Uploaded media: ${input.title}`;

      const result = ctx.repo.createEntry(
        {
          space_id: input.space_id,
          thread_id: input.thread_id ?? null,
          kind: input.kind,
          title: input.title,
          source_name: input.source_name,
          source_url: input.source_url ?? null,
          source_date: input.source_date ?? new Date().toISOString().slice(0, 10),
          content_rights: input.content_rights,
          body: bodyText,
          transcript,
          edit_note: "Captured via upload",
          media: {
            kind: input.media_kind,
            storage_key: storageKey,
            duration_s: input.duration_s ?? (transcript ? 15 : null),
            mime: input.mime,
            checksum,
            crop_box: null,
          },
        },
        actor
      );
      return { statusCode: 201, body: result };
    });
  });

  // FIX #2: Book Page Photo capture with guided prompt extraction & crop_box verification
  app.post("/v1/capture/book-photo", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = flexibleBookPhotoSchema.parse(req.body);
    return withIdempotency(ctx, req, reply, async () => {
      const bytes = input.data_base64
        ? Buffer.from(input.data_base64, "base64")
        : Buffer.from(input.extracted_quote ?? input.title, "utf8");
      const checksum =
        input.checksum ??
        `sha256:${createHash("sha256").update(bytes).digest("hex").slice(0, 24)}`;
      const storageKey =
        input.storage_key ?? `media/${input.space_id}/book-${Date.now()}.jpg`;

      await ctx.providers.storage.put(storageKey, bytes, input.mime);
      ctx.mediaBlobs.set(storageKey, { bytes, mime: input.mime });

      const instruction = input.instruction ?? input.prompt;
      const extracted = await ctx.providers.bookPhoto.extractBookPassage({
        storage_key: storageKey,
        imageBuffer: bytes,
        mime: input.mime,
        crop_box: input.crop_box,
        instruction,
        bookHint: {
          title: input.title,
          publisher: input.source_name,
        },
      });

      const cropBox = input.crop_box ?? extracted.crop_box;
      const quote =
        input.extracted_quote && input.extracted_quote.trim().length > 0
          ? input.extracted_quote
          : extracted.text;

      const result = ctx.repo.createEntry(
        {
          space_id: input.space_id,
          thread_id: input.thread_id ?? null,
          kind: "book",
          title: input.title,
          source_name: input.source_name,
          source_url: input.source_url,
          source_date: input.source_date ?? null,
          content_rights: "third_party_excerpt",
          body: quote,
          context_before: input.context_before ?? extracted.context_before,
          context_after: input.context_after ?? extracted.context_after,
          edit_note: "Captured via book-photo crop verification",
          media: {
            kind: "book_photo",
            storage_key: storageKey,
            duration_s: null,
            mime: input.mime,
            checksum,
            crop_box: cropBox,
          },
        },
        actor
      );

      return {
        statusCode: 201,
        body: {
          ...result,
          verification: {
            crop_box: cropBox,
            confidence: extracted.confidence,
            prompt: instruction ?? null,
            suggested_citation: extracted.suggested_citation,
          },
        },
      };
    });
  });

  app.post("/v1/capture/text", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = captureTextRequestSchema.parse(req.body);
    return withIdempotency(ctx, req, reply, async () => {
      const result = ctx.repo.createEntry(
        {
          space_id: input.space_id,
          thread_id: input.thread_id ?? null,
          kind: input.kind,
          title: input.title,
          source_name: input.source_name,
          source_url: input.source_url ?? null,
          source_date: input.source_date ?? new Date().toISOString().slice(0, 10),
          event_date: input.event_date ?? null,
          content_rights: input.content_rights,
          body: input.body,
          context_before: input.context_before ?? null,
          context_after: input.context_after ?? null,
          edit_note: "Captured text entry",
        },
        actor
      );
      return { statusCode: 201, body: result };
    });
  });

  app.get<{ Querystring: { space_id?: string } }>(
    "/v1/inbox",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      if (!actor.userId) {
        throw new RepositoryError("UNAUTHORIZED", "Authentication required.", 401);
      }
      let spaceId = req.query.space_id;
      if (!spaceId) {
        const spaces = ctx.repo.listUserSpaces(actor.userId);
        spaceId = spaces[0]?.space.id;
      }
      if (!spaceId) {
        return reply.send({ items: [], next_cursor: null });
      }
      const items = ctx.repo.listInbox(spaceId, actor);
      return reply.send({ space_id: spaceId, items, next_cursor: null });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/inbox/:id/file",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = fileInboxEntryRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const entry = ctx.repo.fileInboxEntry(req.params.id, input, actor);
        return { statusCode: 200, body: entry };
      });
    }
  );
}
