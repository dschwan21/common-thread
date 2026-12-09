import type { FastifyInstance } from "fastify";
import {
  addSpaceMemberRequestSchema,
  RepositoryError,
  updateSpaceRequestSchema,
} from "@common-thread/schema";
import {
  resolveActor,
  sendWithEtag,
  withIdempotency,
  type ApiContext,
} from "../context.js";

export function registerSpaceRoutes(app: FastifyInstance, ctx: ApiContext) {
  app.get<{ Params: { handle: string } }>(
    "/v1/spaces/:handle",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const detail = ctx.repo.getSpaceByHandle(req.params.handle, actor);
      if (!detail) {
        throw new RepositoryError("NOT_FOUND", "Space not found.", 404);
      }
      const owner = ctx.repo.getUserById(detail.space.owner_id);
      const snap = ctx.repo.getSnapshot();
      const responses = snap.responses
        .filter(
          (r) =>
            r.space_id === detail.space.id &&
            r.state === "published" &&
            r.deleted_at === null
        )
        .map((r) => ctx.repo.getResponse(r.id, actor))
        .filter((x) => x !== null);

      const payload = {
        ...detail,
        owner,
        responses,
      };
      const isPublic = !ctx.repo.isSpaceMember(detail.space.id, actor.userId);
      return sendWithEtag(req, reply, payload, isPublic);
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/v1/spaces/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const patch = updateSpaceRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const space = ctx.repo.updateSpace(req.params.id, patch, actor);
        return { statusCode: 200, body: space };
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/spaces/:id/members",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const members = ctx.repo.listSpaceMembers(req.params.id, actor);
      return reply.send({ items: members, next_cursor: null });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/spaces/:id/members",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = addSpaceMemberRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const member = ctx.repo.addSpaceMember(req.params.id, input, actor);
        return { statusCode: 201, body: member };
      });
    }
  );

  app.delete<{ Params: { id: string; userId: string } }>(
    "/v1/spaces/:id/members/:userId",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      ctx.repo.removeSpaceMember(req.params.id, req.params.userId, actor);
      return reply.status(204).send();
    }
  );
}
