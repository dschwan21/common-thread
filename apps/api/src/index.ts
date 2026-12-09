import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { ZodError } from "zod";
import {
  createFileBackedRepository,
  createInMemoryRepository,
  RepositoryError,
  type CommonThreadRepository,
} from "@common-thread/schema";
import { createSeededDataset } from "@common-thread/fixtures";
import {
  createLocalDevProviders,
  type ProviderRegistry,
} from "@common-thread/providers";
import { createApiContext, type ApiContext } from "./context.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerSpaceRoutes } from "./routes/spaces.js";
import { registerHubRoutes } from "./routes/hubs.js";
import { registerThreadRoutes } from "./routes/threads.js";
import { registerEntryRoutes } from "./routes/entries.js";
import { registerNotesLinksCompareRoutes } from "./routes/notes-links-compare.js";
import { registerCaptureRoutes } from "./routes/capture.js";
import { registerSearchAndAudioRoutes } from "./routes/search-audio.js";
import { registerResponsesAndSocialRoutes } from "./routes/responses-social.js";
import { registerBillingExportMetaRoutes } from "./routes/billing-export-meta.js";

export interface BuildServerOptions {
  repository?: CommonThreadRepository;
  providers?: ProviderRegistry;
  dataFilePath?: string;
  logger?: boolean;
}

export async function buildServer(options: BuildServerOptions = {}): Promise<{
  app: FastifyInstance;
  repo: CommonThreadRepository;
  ctx: ApiContext;
}> {
  const repo =
    options.repository ??
    (options.dataFilePath
      ? createFileBackedRepository(options.dataFilePath, createSeededDataset)
      : createInMemoryRepository(createSeededDataset()));

  const providers = options.providers ?? createLocalDevProviders();
  const ctx = createApiContext(repo, providers);

  const app = Fastify({ logger: options.logger ?? false });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });
  await app.register(cookie);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: err.flatten(),
        },
      });
    }
    if (err instanceof RepositoryError) {
      return reply.status(err.statusCode).send({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    return reply.status(status).send({
      error: {
        code: "INTERNAL_ERROR",
        message: err.message,
      },
    });
  });

  app.get("/health", async () => ({
    status: "ok",
    service: "common-thread-api",
    mode: process.env.DATABASE_URL ? "postgres" : "local-embedded",
  }));

  app.get("/v1/health", async () => ({
    status: "ok",
    version: "v1",
  }));

  registerAuthRoutes(app, ctx);
  registerSpaceRoutes(app, ctx);
  registerHubRoutes(app, ctx);
  registerThreadRoutes(app, ctx);
  registerEntryRoutes(app, ctx);
  registerNotesLinksCompareRoutes(app, ctx);
  registerCaptureRoutes(app, ctx);
  registerSearchAndAudioRoutes(app, ctx);
  registerResponsesAndSocialRoutes(app, ctx);
  registerBillingExportMetaRoutes(app, ctx);

  return { app, repo, ctx };
}

export type { ApiContext } from "./context.js";
