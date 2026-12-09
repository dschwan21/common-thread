import type { FastifyInstance } from "fastify";
import {
  createEntryRequestSchema,
  createPassageRequestSchema,
  RepositoryError,
  updateEntryRequestSchema,
  withdrawEntryRequestSchema,
} from "@common-thread/schema";
import {
  resolveActor,
  sendWithEtag,
  withIdempotency,
  type ApiContext,
} from "../context.js";

export function registerEntryRoutes(app: FastifyInstance, ctx: ApiContext) {
  app.get<{ Params: { id: string } }>(
    "/v1/entries/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const resolved = ctx.repo.getEntry(req.params.id, actor);
      if (!resolved) {
        throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
      }

      const isMember = ctx.repo.isSpaceMember(
        resolved.entry.space_id,
        actor.userId
      );
      const versions = ctx.repo.listEntryVersions(req.params.id, actor);
      const snapshot = ctx.repo.getSnapshot();
      const passageIds = new Set(resolved.passages.map((p) => p.id));

      const links = snapshot.links.filter(
        (l) =>
          l.deleted_at === null &&
          ((l.from_ref_type === "entry" && l.from_ref_id === resolved.entry.id) ||
            (l.to_ref_type === "entry" && l.to_ref_id === resolved.entry.id) ||
            (l.from_ref_type === "passage" && passageIds.has(l.from_ref_id)) ||
            (l.to_ref_type === "passage" && passageIds.has(l.to_ref_id)))
      );

      const responses = resolved.passages.flatMap((p) =>
        ctx.repo.listPassageResponses(p.id, actor)
      );

      const isWithdrawnPublic = Boolean(resolved.entry.withdrawn_at) && !isMember;
      const sanitizedCurrentVersion =
        isWithdrawnPublic && resolved.current_version
          ? {
              ...resolved.current_version,
              body: "Source withdrawn",
              context_before: null,
              context_after: null,
              transcript: null,
            }
          : resolved.current_version;

      const payload = {
        ...resolved,
        current_version: sanitizedCurrentVersion,
        versions: isWithdrawnPublic ? [] : versions,
        links,
        responses,
        withdrawn: Boolean(resolved.entry.withdrawn_at),
      };

      return sendWithEtag(req, reply, payload, !isMember && resolved.entry.thread_id !== null);
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/entries/:id/versions",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const resolved = ctx.repo.getEntry(req.params.id, actor);
      if (!resolved) {
        throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
      }
      const isMember = ctx.repo.isSpaceMember(
        resolved.entry.space_id,
        actor.userId
      );
      if (resolved.entry.withdrawn_at && !isMember) {
        return reply.send({
          items: [],
          withdrawn: true,
          message: "Source withdrawn",
        });
      }
      const versions = ctx.repo.listEntryVersions(req.params.id, actor);
      return reply.send({ items: versions, next_cursor: null });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/threads/:id/entries",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const threadDetail = ctx.repo.getThreadDetail(req.params.id, actor);
      if (!threadDetail) {
        throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
      }
      const input = createEntryRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const result = ctx.repo.createEntry(
          {
            ...input,
            space_id: threadDetail.space.id,
            thread_id: threadDetail.thread.id,
          },
          actor
        );
        ctx.invalidatedAudioTargets.add(`thread:${threadDetail.thread.id}`);
        return { statusCode: 201, body: result };
      });
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/v1/entries/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const patch = updateEntryRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const result = ctx.repo.updateEntry(req.params.id, patch, actor);
        ctx.audioCache.invalidateEntry(result.entry.id);
        ctx.invalidatedAudioTargets.add(`entry:${result.entry.id}`);
        if (result.entry.thread_id) {
          ctx.invalidatedAudioTargets.add(`thread:${result.entry.thread_id}`);
        }
        return { statusCode: 200, body: result };
      });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/entries/:id/withdraw",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const { reason } = withdrawEntryRequestSchema.parse(req.body);
      const entry = ctx.repo.withdrawEntry(req.params.id, reason, actor);
      ctx.audioCache.invalidateEntry(entry.id);
      ctx.invalidatedAudioTargets.add(`entry:${entry.id}`);
      if (entry.thread_id) {
        ctx.invalidatedAudioTargets.add(`thread:${entry.thread_id}`);
      }
      return reply.send({ entry, withdrawn: true, label: "Source withdrawn" });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/entries/:id/passages",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = createPassageRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const passage = ctx.repo.createPassage(req.params.id, input, actor);
        return { statusCode: 201, body: passage };
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/passages/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const passage = ctx.repo.getPassage(req.params.id, actor);
      if (!passage) {
        throw new RepositoryError("NOT_FOUND", "Passage not found.", 404);
      }
      const reactions = ctx.repo.listPassageReactions(passage.id);
      const responses = ctx.repo.listPassageResponses(passage.id, actor);
      return reply.send({
        passage,
        reactions,
        response_count: responses.length,
      });
    }
  );
}
