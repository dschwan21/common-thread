import type { FastifyInstance } from "fastify";
import {
  createReportRequestSchema,
  createResponseRequestSchema,
  followRequestSchema,
  markNotificationsReadRequestSchema,
  reactionKindSchema,
  RepositoryError,
  responderReplyRequestSchema,
  upsertReplyFlagRequestSchema,
} from "@common-thread/schema";
import {
  resolveActor,
  withIdempotency,
  type ApiContext,
} from "../context.js";

function annotateWithdrawnStatus(
  ctx: ApiContext,
  item: ReturnType<ApiContext["repo"]["listPassageResponses"]>[number]
) {
  const snapshot = ctx.repo.getSnapshot();
  const ver = snapshot.entry_versions.find(
    (v) => v.id === item.response.anchor_version_id
  );
  const entry = ver ? snapshot.entries.find((e) => e.id === ver.entry_id) : null;
  const currentVer = entry?.current_version_id
    ? snapshot.entry_versions.find((v) => v.id === entry.current_version_id) ?? null
    : null;
  const sourceWithdrawn = Boolean(entry?.withdrawn_at);
  const originalChanged = Boolean(
    entry?.current_version_id &&
      entry.current_version_id !== item.response.anchor_version_id
  );

  return {
    ...item,
    source_withdrawn: sourceWithdrawn,
    source_status_label: sourceWithdrawn ? "Source withdrawn" : null,
    anchor_entry_id: entry?.id ?? null,
    anchor_thread_id: entry?.thread_id ?? null,
    anchor_space_id: entry?.space_id ?? null,
    anchor_source_name: entry?.source_name ?? null,
    anchor_source_date: entry?.source_date ?? null,
    anchor_current_version_id: entry?.current_version_id ?? null,
    anchor_current_body: sourceWithdrawn
      ? "Source withdrawn"
      : (currentVer?.body ?? null),
    original_changed: originalChanged,
  };
}

export function registerResponsesAndSocialRoutes(
  app: FastifyInstance,
  ctx: ApiContext
) {
  // Principle 4: Right of reply & responses are NEVER gated by plan limits
  app.post<{ Params: { id: string } }>(
    "/v1/passages/:id/respond",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = createResponseRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const created = ctx.repo.createResponse(req.params.id, input, actor);
        return { statusCode: 201, body: annotateWithdrawnStatus(ctx, created) };
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/passages/:id/responses",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const passage = ctx.repo.getPassage(req.params.id, actor);
      if (!passage) {
        throw new RepositoryError("NOT_FOUND", "Passage not found.", 404);
      }
      // Already sorted source-backed first (FIX #3) by repository
      const list = ctx.repo
        .listPassageResponses(req.params.id, actor)
        .map((item) => annotateWithdrawnStatus(ctx, item));
      return reply.send({
        passage_id: req.params.id,
        items: list,
        next_cursor: null,
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/responses/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const item = ctx.repo.getResponse(req.params.id, actor);
      if (!item) {
        throw new RepositoryError("NOT_FOUND", "Response not found.", 404);
      }
      return reply.send(annotateWithdrawnStatus(ctx, item));
    }
  );

  // Principle 4 + FIX #3: Guaranteed non-hideable Author's Reply Flag (never plan-gated)
  app.put<{ Params: { id: string } }>(
    "/v1/responses/:id/reply-flag",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = upsertReplyFlagRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const flag = ctx.repo.upsertReplyFlag(req.params.id, input, actor);
        return { statusCode: 200, body: flag };
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/responses/:id/reply-flag",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const resp = ctx.repo.getResponse(req.params.id, actor);
      if (!resp) {
        throw new RepositoryError("NOT_FOUND", "Response not found.", 404);
      }
      const flag = ctx.repo.getReplyFlag(req.params.id, actor);
      return reply.send({
        response_id: req.params.id,
        reply_flag: flag,
        notified_label:
          flag && flag.state === "notified" && flag.notified_at
            ? `Author notified on ${flag.notified_at.slice(0, 10)}`
            : null,
      });
    }
  );

  // One-level-down responder reply (once only)
  app.post<{ Params: { id: string } }>(
    "/v1/responses/:id/reply-flag/reply",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const existing = ctx.repo.getReplyFlag(req.params.id, actor);
      if (existing?.responder_reply_body) {
        throw new RepositoryError(
          "ALREADY_REPLIED",
          "Responder may only reply once to an Author's Reply Flag (one level down).",
          409
        );
      }
      const { body } = responderReplyRequestSchema.parse(req.body);
      const flag = ctx.repo.addResponderReply(req.params.id, body, actor);
      return reply.status(200).send(flag);
    }
  );

  // --- Reactions ---

  app.put<{ Params: { id: string; kind: string } }>(
    "/v1/passages/:id/reactions/:kind",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const kind = reactionKindSchema.parse(req.params.kind);
      const passage = ctx.repo.getPassage(req.params.id, actor);
      if (!passage) {
        throw new RepositoryError("NOT_FOUND", "Passage not found.", 404);
      }
      const reaction = ctx.repo.putReaction(req.params.id, kind, actor);
      return reply.send(reaction);
    }
  );

  app.delete<{ Params: { id: string; kind: string } }>(
    "/v1/passages/:id/reactions/:kind",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const kind = reactionKindSchema.parse(req.params.kind);
      ctx.repo.deleteReaction(req.params.id, kind, actor);
      return reply.status(204).send();
    }
  );

  // --- Follows ---

  app.put("/v1/follows", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const { target_type, target_id } = followRequestSchema.parse(req.body);
    const follow = ctx.repo.putFollow(target_type, target_id, actor);
    return reply.send(follow);
  });

  app.delete("/v1/follows", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const { target_type, target_id } = followRequestSchema.parse(req.body);
    ctx.repo.deleteFollow(target_type, target_id, actor);
    return reply.status(204).send();
  });

  // --- Notifications ---

  app.get("/v1/notifications", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const items = ctx.repo.listNotifications(actor);
    return reply.send({
      items,
      unread_count: items.filter((n) => n.read_at === null).length,
      next_cursor: null,
    });
  });

  app.post("/v1/notifications/read", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = markNotificationsReadRequestSchema.parse(req.body ?? {});
    const marked = ctx.repo.markNotificationsRead(input, actor);
    return reply.send({ marked });
  });

  // --- Reports ---

  app.post("/v1/reports", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = createReportRequestSchema.parse(req.body);
    const report = ctx.repo.createReport(input, actor);
    return reply.status(201).send(report);
  });
}
