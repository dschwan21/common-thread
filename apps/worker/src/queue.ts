import { generateUuidV7 } from "@common-thread/schema";
import type {
  EnqueueOptions,
  JobQueue,
  JobRecord,
  JobResult,
  JobStatus,
  WorkerJob,
} from "./types.js";

export type JobHandler = (job: WorkerJob) => Promise<JobResult>;

export interface InProcessQueueOptions {
  concurrency?: number;
  defaultMaxAttempts?: number;
  retryDelayMs?: number;
}

/**
 * Local dev & test async background JobQueue running in-process with concurrency control,
 * automatic retries, status inspection, and deterministic `drain()`.
 */
export class InProcessJobQueue implements JobQueue {
  readonly mode = "in-process" as const;
  private readonly handler: JobHandler;
  private readonly concurrency: number;
  private readonly defaultMaxAttempts: number;
  private readonly retryDelayMs: number;
  private readonly jobs = new Map<string, JobRecord>();
  private readonly pendingIds: string[] = [];
  private activeCount = 0;
  private closed = false;
  private drainResolvers: Array<() => void> = [];

  constructor(handler: JobHandler, options: InProcessQueueOptions = {}) {
    this.handler = handler;
    this.concurrency = Math.max(1, options.concurrency ?? 4);
    this.defaultMaxAttempts = Math.max(1, options.defaultMaxAttempts ?? 3);
    this.retryDelayMs = Math.max(0, options.retryDelayMs ?? 15);
  }

  async enqueue<T extends WorkerJob>(
    payload: T,
    options: EnqueueOptions = {}
  ): Promise<JobRecord<T>> {
    if (this.closed) {
      throw new Error("Cannot enqueue job on a closed JobQueue.");
    }
    const record: JobRecord<T> = {
      id: generateUuidV7(),
      kind: payload.kind,
      payload,
      status: "queued",
      attempts: 0,
      maxAttempts: options.maxAttempts ?? this.defaultMaxAttempts,
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(record.id, record);
    this.pendingIds.push(record.id);
    this.schedule();
    return { ...record };
  }

  async getJob(id: string): Promise<JobRecord | null> {
    const rec = this.jobs.get(id);
    return rec ? { ...rec } : null;
  }

  async listJobs(filter?: {
    status?: JobStatus;
    kind?: WorkerJob["kind"];
  }): Promise<JobRecord[]> {
    const all = Array.from(this.jobs.values());
    return all
      .filter((j) => {
        if (filter?.status && j.status !== filter.status) return false;
        if (filter?.kind && j.kind !== filter.kind) return false;
        return true;
      })
      .map((j) => ({ ...j }));
  }

  async drain(): Promise<void> {
    if (this.pendingIds.length === 0 && this.activeCount === 0) {
      return;
    }
    await new Promise<void>((resolve) => {
      this.drainResolvers.push(resolve);
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.drain();
  }

  private schedule(): void {
    while (
      !this.closed &&
      this.activeCount < this.concurrency &&
      this.pendingIds.length > 0
    ) {
      const nextId = this.pendingIds.shift();
      if (!nextId) break;
      const record = this.jobs.get(nextId);
      if (!record) continue;
      this.activeCount += 1;
      queueMicrotask(() => {
        void this.runJob(record);
      });
    }
    this.checkDrained();
  }

  private async runJob(record: JobRecord): Promise<void> {
    record.status = "running";
    record.startedAt = record.startedAt ?? new Date().toISOString();
    record.attempts += 1;

    try {
      const result = await this.handler(record.payload);
      record.result = result;
      if (result.ok) {
        record.status = "completed";
        record.completedAt = new Date().toISOString();
      } else {
        throw new Error(result.detail);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      record.error = message;
      if (record.attempts < record.maxAttempts && !this.closed) {
        record.status = "queued";
        if (this.retryDelayMs > 0) {
          await new Promise((r) => setTimeout(r, this.retryDelayMs));
        }
        this.pendingIds.push(record.id);
      } else {
        record.status = "failed";
        record.completedAt = new Date().toISOString();
      }
    } finally {
      this.activeCount -= 1;
      this.schedule();
    }
  }

  private checkDrained(): void {
    if (this.pendingIds.length === 0 && this.activeCount === 0) {
      const resolvers = this.drainResolvers.splice(0, this.drainResolvers.length);
      for (const resolve of resolvers) resolve();
    }
  }
}

export interface RedisBullMqTransport {
  add(
    name: string,
    data: WorkerJob,
    opts?: { jobId?: string; attempts?: number }
  ): Promise<{ id: string }>;
  close?(): Promise<void>;
}

export interface RedisJobQueueOptions {
  redisUrl: string;
  queueName?: string;
  transport?: RedisBullMqTransport;
  handler?: JobHandler;
}

/**
 * Redis/BullMQ JobQueue adapter activated when `REDIS_URL` is configured.
 * Supports injecting a BullMQ Queue transport directly or running with a local
 * record mirror so jobs remain observable via the unified `JobQueue` interface.
 */
export class RedisJobQueueAdapter implements JobQueue {
  readonly mode = "redis" as const;
  readonly redisUrl: string;
  readonly queueName: string;
  private readonly transport?: RedisBullMqTransport;
  private readonly fallbackQueue?: InProcessJobQueue;
  private readonly records = new Map<string, JobRecord>();

  constructor(options: RedisJobQueueOptions) {
    this.redisUrl = options.redisUrl;
    this.queueName = options.queueName ?? "common-thread-jobs";
    this.transport = options.transport;
    if (!this.transport && options.handler) {
      // Graceful fallback runner if REDIS_URL is configured without an active BullMQ transport instance
      this.fallbackQueue = new InProcessJobQueue(options.handler);
    }
  }

  async enqueue<T extends WorkerJob>(
    payload: T,
    options: EnqueueOptions = {}
  ): Promise<JobRecord<T>> {
    if (this.transport) {
      const id = generateUuidV7();
      const added = await this.transport.add(payload.kind, payload, {
        jobId: id,
        attempts: options.maxAttempts ?? 3,
      });
      const rec: JobRecord<T> = {
        id: added.id ?? id,
        kind: payload.kind,
        payload,
        status: "queued",
        attempts: 0,
        maxAttempts: options.maxAttempts ?? 3,
        createdAt: new Date().toISOString(),
      };
      this.records.set(rec.id, rec);
      return { ...rec };
    }

    if (this.fallbackQueue) {
      return this.fallbackQueue.enqueue(payload, options);
    }

    throw new Error(
      `RedisJobQueueAdapter (${this.redisUrl}) requires a BullMQ transport or fallback handler.`
    );
  }

  async getJob(id: string): Promise<JobRecord | null> {
    if (this.transport) {
      const rec = this.records.get(id);
      return rec ? { ...rec } : null;
    }
    return this.fallbackQueue ? this.fallbackQueue.getJob(id) : null;
  }

  async listJobs(filter?: {
    status?: JobStatus;
    kind?: WorkerJob["kind"];
  }): Promise<JobRecord[]> {
    if (this.transport) {
      return Array.from(this.records.values())
        .filter((j) => {
          if (filter?.status && j.status !== filter.status) return false;
          if (filter?.kind && j.kind !== filter.kind) return false;
          return true;
        })
        .map((j) => ({ ...j }));
    }
    return this.fallbackQueue ? this.fallbackQueue.listJobs(filter) : [];
  }

  async drain(): Promise<void> {
    if (this.fallbackQueue) {
      await this.fallbackQueue.drain();
    }
  }

  async close(): Promise<void> {
    if (this.transport?.close) {
      await this.transport.close();
    }
    if (this.fallbackQueue) {
      await this.fallbackQueue.close();
    }
  }
}

export function createJobQueue(
  handler: JobHandler,
  options: {
    redisUrl?: string;
    queueName?: string;
    redisTransport?: RedisBullMqTransport;
    concurrency?: number;
    defaultMaxAttempts?: number;
    retryDelayMs?: number;
  } = {}
): JobQueue {
  const redisUrl = options.redisUrl ?? process.env.REDIS_URL;
  if (redisUrl) {
    return new RedisJobQueueAdapter({
      redisUrl,
      queueName: options.queueName,
      transport: options.redisTransport,
      handler,
    });
  }
  return new InProcessJobQueue(handler, {
    concurrency: options.concurrency,
    defaultMaxAttempts: options.defaultMaxAttempts,
    retryDelayMs: options.retryDelayMs,
  });
}
