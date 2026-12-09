import type { CommonThreadRepository } from "@common-thread/schema";
import {
  createWorkerContext,
  executeWorkerJob,
  type CreateWorkerContextOptions,
  type WorkerContext,
} from "./handlers.js";
import {
  createJobQueue,
  type RedisBullMqTransport,
} from "./queue.js";
import type { JobQueue } from "./types.js";

export * from "./types.js";
export * from "./handlers.js";
export * from "./queue.js";

export interface WorkerRuntime {
  context: WorkerContext;
  queue: JobQueue;
}

export interface CreateWorkerRuntimeOptions extends CreateWorkerContextOptions {
  redisUrl?: string;
  queueName?: string;
  redisTransport?: RedisBullMqTransport;
  concurrency?: number;
  defaultMaxAttempts?: number;
  retryDelayMs?: number;
}

/**
 * Convenience factory wiring a WorkerContext (search indexer, audio synthesizer + chunk cache,
 * transcription, storage, email) directly to an async JobQueue (in-process or Redis/BullMQ).
 */
export function createWorkerRuntime(
  repo: CommonThreadRepository,
  options: CreateWorkerRuntimeOptions = {}
): WorkerRuntime {
  const context = createWorkerContext(repo, options);
  const queue = createJobQueue(
    (job) => executeWorkerJob(job, context),
    {
      redisUrl: options.redisUrl,
      queueName: options.queueName,
      redisTransport: options.redisTransport,
      concurrency: options.concurrency,
      defaultMaxAttempts: options.defaultMaxAttempts,
      retryDelayMs: options.retryDelayMs,
    }
  );
  return { context, queue };
}
