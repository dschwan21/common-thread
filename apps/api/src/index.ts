import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import {
  createFileBackedRepository,
  createInMemoryRepository,
  RepositoryError,
  type CommonThreadRepository,
} from "@common-thread/schema";
import { createSeededDataset } from "@common-thread/fixtures";

export interface BuildServerOptions {
  repository?: CommonThreadRepository;
  dataFilePath?: string;
  logger?: boolean;
}

export async function buildServer(
  options: BuildServerOptions = {}
): Promise<{ app: FastifyInstance; repo: CommonThreadRepository }> {
  const repo =
    options.repository ??
    (options.dataFilePath
      ? createFileBackedRepository(options.dataFilePath, createSeededDataset)
      : createInMemoryRepository(createSeededDataset()));

  const app = Fastify({ logger: options.logger ?? false });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });
  await app.register(cookie);

  app.setErrorHandler((err, _req, reply) => {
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

  return { app, repo };
}
