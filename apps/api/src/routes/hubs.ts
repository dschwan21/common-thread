import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  createHubRequestSchema,
  createInMemoryRepository,
  createSubjectRequestSchema,
  RepositoryError,
  updateHubLayoutRequestSchema,
  updateHubRequestSchema,
  updateSubjectRequestSchema,
} from "@common-thread/schema";
import { generateStressHub } from "@common-thread/fixtures";
import {
  resolveActor,
  sendWithEtag,
  withIdempotency,
  type ApiContext,
} from "../context.js";

const foldStateBodySchema = z.object({
  folded: z.record(z.string(), z.boolean()),
});

export function registerHubRoutes(app: FastifyInstance, ctx: ApiContext) {
  app.get<{ Params: { id: string } }>("/v1/hubs/:id", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const hub = ctx.repo.getHub(req.params.id, actor);
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    return sendWithEtag(req, reply, hub, hub.visibility === "public");
  });

  app.post<{ Params: { id: string } }>(
    "/v1/spaces/:id/hubs",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = createHubRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const hub = ctx.repo.createHub(req.params.id, input, actor);
        return { statusCode: 201, body: hub };
      });
    }
  );

  app.patch<{ Params: { id: string } }>("/v1/hubs/:id", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const patch = updateHubRequestSchema.parse(req.body);
    return withIdempotency(ctx, req, reply, async () => {
      const hub = ctx.repo.updateHub(req.params.id, patch, actor);
      return { statusCode: 200, body: hub };
    });
  });

  app.put<{ Params: { id: string } }>(
    "/v1/hubs/:id/layout",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const { position } = updateHubLayoutRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const hub = ctx.repo.updateHubLayout(req.params.id, position, actor);
        return { statusCode: 200, body: hub };
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/hubs/:id/fold-state",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const hub = ctx.repo.getHub(req.params.id, actor);
      if (!hub) {
        throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
      }
      const key = `${actor.userId ?? "anon"}:${hub.id}`;
      return reply.send({ folded: ctx.foldState.get(key) ?? {} });
    }
  );

  app.put<{ Params: { id: string } }>(
    "/v1/hubs/:id/fold-state",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const hub = ctx.repo.getHub(req.params.id, actor);
      if (!hub) {
        throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
      }
      const { folded } = foldStateBodySchema.parse(req.body);
      const key = `${actor.userId ?? "anon"}:${hub.id}`;
      ctx.foldState.set(key, folded);
      return reply.send({ hub_id: hub.id, folded });
    }
  );

  app.get<{ Params: { id: string }; Querystring: { stress?: string } }>(
    "/v1/hubs/:id/graph",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);

      // A4 stress benchmark support: ?stress=300 returns generateStressHub(300)
      const stressParam = req.query.stress ? Number(req.query.stress) : 0;
      let graph;
      let snapshot;
      if (Number.isFinite(stressParam) && stressParam >= 12) {
        const clamped = Math.min(600, Math.floor(stressParam));
        const stress = generateStressHub(clamped);
        const stressRepo = createInMemoryRepository(stress.snapshot);
        graph = stressRepo.getHubGraph(stress.rootHubId, { userId: null });
        snapshot = stress.snapshot;
      } else {
        graph = ctx.repo.getHubGraph(req.params.id, actor);
        snapshot = ctx.repo.getSnapshot();
      }

      if (!graph) {
        throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
      }

      const foldKey = `${actor.userId ?? "anon"}:${graph.hub.id}`;
      const foldState = ctx.foldState.get(foldKey) ?? {};

      // Enrich thread nodes with date_span and new_count for radial graph & index view
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const enrichedThreads = graph.threads.map((item) => {
        const entries = snapshot.entries.filter(
          (e) => e.thread_id === item.thread.id && e.deleted_at === null
        );
        const dates = entries
          .map((e) => e.source_date ?? e.event_date)
          .filter((d): d is string => Boolean(d))
          .sort();
        const newCount = entries.filter(
          (e) => Date.parse(e.added_at) >= sevenDaysAgo
        ).length;
        const latestEntry = entries[entries.length - 1];
        const latestVer = latestEntry?.current_version_id
          ? snapshot.entry_versions.find(
              (v) => v.id === latestEntry.current_version_id
            )
          : null;

        return {
          ...item,
          new_count: newCount,
          date_span: {
            earliest: dates[0] ?? null,
            latest: dates[dates.length - 1] ?? null,
          },
          latest_quote: latestVer?.quote_summary ?? latestVer?.body.slice(0, 180) ?? null,
        };
      });

      const edges = [
        ...enrichedThreads.flatMap((t) =>
          t.subject_ids.map((sid) => ({
            id: `sub:${sid}->${t.thread.id}`,
            from_id: sid,
            to_id: t.thread.id,
            kind: "subject_membership" as const,
          }))
        ),
        ...graph.child_hubs.map((c) => ({
          id: `portal:${graph.hub.id}->${c.hub.id}`,
          from_id: graph.hub.id,
          to_id: c.hub.id,
          kind: "child_portal" as const,
        })),
        ...graph.cross_links.map((cl) => ({
          id: `compare:${cl.link.id}`,
          from_id: cl.from_thread_id,
          to_id: cl.to_thread_id,
          kind: "compare_link" as const,
          label: cl.link.label,
        })),
      ];

      const payload = {
        ...graph,
        threads: enrichedThreads,
        edges,
        fold_state: foldState,
      };

      const isPublic =
        graph.hub.visibility === "public" &&
        !ctx.repo.isSpaceMember(graph.hub.space_id, actor.userId);
      return sendWithEtag(req, reply, payload, isPublic);
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/hubs/:id/subjects",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const input = createSubjectRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const subject = ctx.repo.createSubject(req.params.id, input, actor);
        return { statusCode: 201, body: subject };
      });
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/v1/subjects/:id",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const patch = updateSubjectRequestSchema.parse(req.body);
      return withIdempotency(ctx, req, reply, async () => {
        const subject = ctx.repo.updateSubject(req.params.id, patch, actor);
        return { statusCode: 200, body: subject };
      });
    }
  );
}
