import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  billingCheckoutRequestSchema,
  createExportRequestSchema,
  PLAN_LIMITS,
  RepositoryError,
  spacePlanSchema,
  uuidSchema,
} from "@common-thread/schema";
import { resolveActor, type ApiContext } from "../context.js";

const billingPortalSchema = z.object({
  space_id: uuidSchema,
  return_url: z.string().url().optional(),
});

const stripeWebhookSchema = z.object({
  type: z.string(),
  data: z.object({
    object: z.object({
      space_id: uuidSchema.optional(),
      plan: spacePlanSchema.optional(),
    }),
  }),
});

export function registerBillingExportMetaRoutes(
  app: FastifyInstance,
  ctx: ApiContext
) {
  // --- Billing & Plan Usage ---

  app.post("/v1/billing/checkout", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = billingCheckoutRequestSchema.parse(req.body);
    if (!ctx.repo.isSpaceMember(input.space_id, actor.userId)) {
      throw new RepositoryError("FORBIDDEN", "Space membership required.", 403);
    }
    const session = await ctx.providers.billing.createCheckoutSession({
      spaceId: input.space_id,
      plan: input.plan,
      returnUrl: input.return_url ?? "http://localhost:3000/settings/billing",
    });
    return reply.send(session);
  });

  app.post("/v1/billing/portal", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = billingPortalSchema.parse(req.body);
    if (!ctx.repo.isSpaceMember(input.space_id, actor.userId)) {
      throw new RepositoryError("FORBIDDEN", "Space membership required.", 403);
    }
    const portal = await ctx.providers.billing.createPortalSession({
      spaceId: input.space_id,
      returnUrl: input.return_url ?? "http://localhost:3000/settings/billing",
    });
    return reply.send(portal);
  });

  app.post("/v1/billing/webhooks/stripe", async (req, reply) => {
    const evt = stripeWebhookSchema.parse(req.body);
    const { space_id, plan } = evt.data.object;
    if (
      (evt.type === "checkout.session.completed" ||
        evt.type === "customer.subscription.updated") &&
      space_id &&
      plan
    ) {
      const space = ctx.repo.getSpaceById(space_id);
      if (space) {
        space.plan = plan;
        space.updated_at = new Date().toISOString();
        ctx.repo.flush?.();
      }
    }
    return reply.send({ received: true, type: evt.type });
  });

  app.get<{ Querystring: { space_id?: string } }>(
    "/v1/billing/usage",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      if (!actor.userId) {
        throw new RepositoryError("UNAUTHORIZED", "Authentication required.", 401);
      }
      const spaceId =
        req.query.space_id ?? ctx.repo.listUserSpaces(actor.userId)[0]?.space.id;
      if (!spaceId || !ctx.repo.isSpaceMember(spaceId, actor.userId)) {
        throw new RepositoryError("FORBIDDEN", "Space access required.", 403);
      }
      const space = ctx.repo.getSpaceById(spaceId);
      if (!space) {
        throw new RepositoryError("NOT_FOUND", "Space not found.", 404);
      }

      const snap = ctx.repo.getSnapshot();
      const hubs = snap.hubs.filter(
        (h) => h.space_id === spaceId && h.deleted_at === null
      );
      const entries = snap.entries.filter(
        (e) => e.space_id === spaceId && e.deleted_at === null
      );
      const today = new Date().toISOString().slice(0, 10);
      const dailyNewAudio = snap.usage_events
        .filter(
          (u) =>
            u.space_id === spaceId &&
            u.kind === "audio.generate" &&
            u.created_at.startsWith(today)
        )
        .reduce((sum, u) => sum + u.amount, 0);

      return reply.send({
        space_id: space.id,
        plan: space.plan,
        limits: PLAN_LIMITS[space.plan],
        usage: {
          public_hubs: hubs.filter((h) => h.visibility === "public").length,
          private_draft_hubs: hubs.filter((h) => h.visibility !== "public").length,
          entries: entries.length,
          daily_new_audio_generations: dailyNewAudio,
        },
        guarantees: {
          responses_gated: false,
          reply_flags_gated: false,
          cached_audio_playback: "unlimited",
        },
      });
    }
  );

  // --- Export (JSON & Markdown) ---

  app.post("/v1/export", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = createExportRequestSchema.parse(req.body);
    const job = ctx.repo.createExportJob(input.space_id, input.format, actor);
    return reply.status(201).send(job);
  });

  app.get<{ Params: { id: string } }>("/v1/export/:id", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const job = ctx.repo.getExportJob(req.params.id, actor);
    if (!job) {
      throw new RepositoryError("NOT_FOUND", "Export job not found.", 404);
    }

    const snap = ctx.repo.getSnapshot();
    const space = ctx.repo.getSpaceById(job.space_id);
    const hubs = snap.hubs.filter(
      (h) => h.space_id === job.space_id && h.deleted_at === null
    );
    const hubIds = new Set(hubs.map((h) => h.id));
    const threads = snap.threads.filter(
      (t) => hubIds.has(t.hub_id) && t.deleted_at === null
    );
    const entries = snap.entries.filter(
      (e) => e.space_id === job.space_id && e.deleted_at === null
    );
    const entryIds = new Set(entries.map((e) => e.id));
    const entryVersions = snap.entry_versions.filter((v) =>
      entryIds.has(v.entry_id)
    );

    if (job.format === "markdown") {
      const lines: string[] = [
        `# ${space?.name ?? "Common Thread Space"} Export`,
        "",
        `Exported at: ${new Date().toISOString()}`,
        "",
      ];
      for (const hub of hubs) {
        lines.push(`## Hub: ${hub.title} (${hub.visibility})`, "", hub.summary, "");
        const hubThreads = threads.filter((t) => t.hub_id === hub.id);
        for (const thread of hubThreads) {
          lines.push(`### Thread: ${thread.title}`, "", thread.summary, "");
          const threadEntries = entries.filter((e) => e.thread_id === thread.id);
          for (const entry of threadEntries) {
            const ver = entryVersions.find((v) => v.id === entry.current_version_id);
            lines.push(
              `#### ${entry.title}`,
              `- Source: ${entry.source_name}${entry.source_date ? ` (${entry.source_date})` : ""}`,
              `- Kind: ${entry.kind} | Rights: ${entry.content_rights}`,
              "",
              ver?.body ?? "",
              ""
            );
          }
        }
      }
      reply.header("Content-Type", "text/markdown; charset=utf-8");
      return reply.send(lines.join("\n"));
    }

    return reply.send({
      job,
      space,
      hubs,
      threads,
      entries,
      entry_versions: entryVersions,
    });
  });

  // --- oEmbed ---

  app.get<{ Querystring: { url?: string } }>("/v1/oembed", async (req, reply) => {
    const rawUrl = req.query.url;
    if (!rawUrl) {
      throw new RepositoryError("INVALID_QUERY", "Query parameter 'url' is required.", 400);
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new RepositoryError("INVALID_QUERY", "Invalid URL supplied to oEmbed.", 400);
    }

    const actor = resolveActor(ctx, req);
    const parts = parsed.pathname.split("/").filter(Boolean);
    const lastId = parts[parts.length - 1] ?? "";
    let title = "Common Thread Primary-Source Record";
    let authorName = "Common Thread";

    const thread = ctx.repo.getThreadDetail(lastId, actor);
    if (thread) {
      title = thread.thread.title;
      authorName = thread.space.name;
    } else {
      const hub = ctx.repo.getHub(lastId, actor);
      if (hub) {
        title = hub.title;
        authorName = ctx.repo.getSpaceById(hub.space_id)?.name ?? authorName;
      } else {
        const entry = ctx.repo.getEntry(lastId, actor);
        if (entry) {
          title = entry.entry.title;
          authorName = ctx.repo.getSpaceById(entry.entry.space_id)?.name ?? authorName;
        }
      }
    }

    return reply.send({
      version: "1.0",
      type: "rich",
      provider_name: "Common Thread",
      provider_url: `${parsed.protocol}//${parsed.host}`,
      title,
      author_name: authorName,
      width: 640,
      height: 360,
      html: `<iframe src="${rawUrl}" width="640" height="360" frameborder="0" title="${title.replace(/"/g, "&quot;")}"></iframe>`,
    });
  });

  // --- OpenAPI 3.1 Document ---

  app.get("/v1/openapi.json", async () => ({
    openapi: "3.1.0",
    info: {
      title: "Common Thread v1 API",
      version: "1.0.0",
      description:
        "Primary-source research hubs, timelines, word-level comparisons, and guaranteed right of reply.",
    },
    paths: {
      "/health": { get: { summary: "Service health" } },
      "/v1/auth/magic-link": { post: { summary: "Request magic login link" } },
      "/v1/auth/callback": { post: { summary: "Complete magic link login" } },
      "/v1/auth/dev-login": { post: { summary: "Local/E2E instant user switch" } },
      "/v1/auth/logout": { post: { summary: "End session" } },
      "/v1/me": { get: { summary: "Current authenticated user & spaces" } },
      "/v1/spaces/{handle}": { get: { summary: "Get space by handle" } },
      "/v1/spaces/{id}": { patch: { summary: "Update space" } },
      "/v1/spaces/{id}/members": {
        get: { summary: "List space members" },
        post: { summary: "Add space member" },
      },
      "/v1/spaces/{id}/members/{userId}": {
        delete: { summary: "Remove space member" },
      },
      "/v1/hubs/{id}": {
        get: { summary: "Get hub" },
        patch: { summary: "Update hub (with cycle check)" },
      },
      "/v1/spaces/{id}/hubs": { post: { summary: "Create hub" } },
      "/v1/hubs/{id}/layout": { put: { summary: "Save hub node positions" } },
      "/v1/hubs/{id}/fold-state": {
        get: { summary: "Get per-user fold state" },
        put: { summary: "Save per-user fold state" },
      },
      "/v1/hubs/{id}/graph": {
        get: { summary: "Get radial Hub Graph (supports ?stress=300)" },
      },
      "/v1/hubs/{id}/subjects": { post: { summary: "Create subject" } },
      "/v1/subjects/{id}": { patch: { summary: "Update subject" } },
      "/v1/threads/{id}": {
        get: { summary: "Get hydrated thread detail" },
        patch: { summary: "Update thread" },
      },
      "/v1/hubs/{id}/threads": { post: { summary: "Create thread" } },
      "/v1/threads/{id}/publish": { post: { summary: "Publish thread with checklist" } },
      "/v1/threads/{id}/unpublish": { post: { summary: "Unpublish thread" } },
      "/v1/threads/{id}/sections": { post: { summary: "Create phase or event_group section" } },
      "/v1/threads/{id}/import": { post: { summary: "Import CSV or Markdown entries" } },
      "/v1/entries/{id}": {
        get: { summary: "Get hydrated entry" },
        patch: { summary: "Edit entry (requires edit_note on published threads)" },
      },
      "/v1/entries/{id}/versions": { get: { summary: "List immutable entry_versions" } },
      "/v1/threads/{id}/entries": { post: { summary: "Create entry in thread" } },
      "/v1/entries/{id}/withdraw": { post: { summary: "Withdraw source entry" } },
      "/v1/entries/{id}/passages": { post: { summary: "Create passage anchor" } },
      "/v1/passages/{id}": { get: { summary: "Get passage" } },
      "/v1/notes": { post: { summary: "Create author note" } },
      "/v1/notes/{id}": {
        patch: { summary: "Update note (appends edit_history)" },
        delete: { summary: "Soft-delete note" },
      },
      "/v1/links": { post: { summary: "Create compare/cross-reference link" } },
      "/v1/links/{id}": { delete: { summary: "Delete link" } },
      "/v1/links/suggestions": { get: { summary: "Suggest candidate disagreement links" } },
      "/v1/compare": { get: { summary: "Word-level LCS diff + elapsed span" } },
      "/v1/capture/url": { post: { summary: "Capture URL excerpt" } },
      "/v1/capture/upload": { post: { summary: "Upload media + transcription hook" } },
      "/v1/capture/book-photo": { post: { summary: "Book page photo capture + crop_box" } },
      "/v1/capture/text": { post: { summary: "Capture text entry" } },
      "/v1/inbox": { get: { summary: "List unfiled inbox entries" } },
      "/v1/inbox/{id}/file": { post: { summary: "File inbox entry into thread" } },
      "/v1/search": { get: { summary: "Grounded search & Question Mode pointers" } },
      "/v1/hubs/{id}/suggested-questions": { get: { summary: "Hub suggested questions" } },
      "/v1/audio": { post: { summary: "Get cached or generate multi-voice audio" } },
      "/v1/audio/{id}": { get: { summary: "Get generated audio metadata" } },
      "/v1/audio/{id}/chunk/{chunkIdx}": { get: { summary: "Stream playable audio/wav chunk" } },
      "/v1/spaces/{id}/pronunciations": {
        get: { summary: "List pronunciation overrides" },
        put: { summary: "Upsert pronunciation overrides" },
      },
      "/v1/passages/{id}/respond": { post: { summary: "Publish anchored response" } },
      "/v1/passages/{id}/responses": { get: { summary: "List responses (source-backed first)" } },
      "/v1/responses/{id}": { get: { summary: "Get response with reply flag" } },
      "/v1/responses/{id}/reply-flag": {
        get: { summary: "Get Author's Reply Flag" },
        put: { summary: "Set/update canonical Author's Reply Flag" },
      },
      "/v1/responses/{id}/reply-flag/reply": {
        post: { summary: "One-level-down responder follow-up" },
      },
      "/v1/passages/{id}/reactions/{kind}": {
        put: { summary: "Add passage reaction" },
        delete: { summary: "Remove passage reaction" },
      },
      "/v1/follows": {
        put: { summary: "Follow space/hub/thread" },
        delete: { summary: "Unfollow space/hub/thread" },
      },
      "/v1/notifications": { get: { summary: "List notifications" } },
      "/v1/notifications/read": { post: { summary: "Mark notifications read" } },
      "/v1/reports": { post: { summary: "Submit moderation report" } },
      "/v1/billing/checkout": { post: { summary: "Create checkout session" } },
      "/v1/billing/portal": { post: { summary: "Create billing portal session" } },
      "/v1/billing/webhooks/stripe": { post: { summary: "Stripe webhook receiver" } },
      "/v1/billing/usage": { get: { summary: "Current plan limits & usage" } },
      "/v1/export": { post: { summary: "Create space export job" } },
      "/v1/export/{id}": { get: { summary: "Download JSON or Markdown export" } },
      "/v1/oembed": { get: { summary: "oEmbed 1.0 representation" } },
    },
  }));
}
