import { describe, expect, it, vi } from "vitest";
import { createInMemoryRepository } from "@common-thread/schema";
import { createSeededDataset, SEED_IDS } from "@common-thread/fixtures";
import { parseWavHeader } from "@common-thread/audio";
import { MemoryEmailProvider } from "@common-thread/providers";
import {
  InProcessJobQueue,
  RedisJobQueueAdapter,
  createJobQueue,
  createWorkerRuntime,
  processWorkerJob,
  type RedisBullMqTransport,
} from "../src/index.js";

function makeRepo() {
  return createInMemoryRepository(createSeededDataset());
}

describe("@common-thread/worker", () => {
  it("runs all 4 background job kinds (index-entry, transcribe-media, generate-audio, send-notification) via InProcessJobQueue", async () => {
    const repo = makeRepo();
    const { context, queue } = createWorkerRuntime(repo, {
      concurrency: 2,
      retryDelayMs: 5,
    });

    expect(queue.mode).toBe("in-process");

    // 1. index-entry
    const idxJob = await queue.enqueue({
      kind: "index-entry",
      entryId: SEED_IDS.entries.calloway2024ForumVideo,
    });

    // 2. transcribe-media
    const trJob = await queue.enqueue({
      kind: "transcribe-media",
      entryId: SEED_IDS.entries.hearingTestimony2023Audio,
      storageKey: "media/civic-record/hearing-2023-10-12-delgado.mp3",
      mime: "audio/mpeg",
      speakerName: "Maria Delgado",
    });

    // 3. generate-audio
    const audJob = await queue.enqueue({
      kind: "generate-audio",
      threadId: SEED_IDS.threads.rentPricingSoftware,
      voiceSet: "default-3voice",
    });

    // 4. send-notification
    const notifJob = await queue.enqueue({
      kind: "send-notification",
      userId: SEED_IDS.users.mayaChen,
      subject: "New response on Rent-pricing software",
      text: "Elena Vance published a sourced response.",
    });

    await queue.drain();

    const idxDone = await queue.getJob(idxJob.id);
    expect(idxDone?.status).toBe("completed");
    expect(idxDone?.result?.ok).toBe(true);
    expect(
      context.indexedDocuments.get(SEED_IDS.entries.calloway2024ForumVideo)?.length
    ).toBeGreaterThanOrEqual(3);

    const trDone = await queue.getJob(trJob.id);
    expect(trDone?.status).toBe("completed");
    expect(Array.isArray(trDone?.result?.data?.segments)).toBe(true);

    const audDone = await queue.getJob(audJob.id);
    expect(audDone?.status).toBe("completed");
    const storageKey = audDone?.result?.data?.storageKey as string;
    expect(storageKey).toBeTruthy();
    const storedWav = await context.providers.storage.get(storageKey);
    expect(storedWav).not.toBeNull();
    expect(parseWavHeader(storedWav!.data)).not.toBeNull();

    const notifDone = await queue.getJob(notifJob.id);
    expect(notifDone?.status).toBe("completed");
    const memEmail = context.providers.email as MemoryEmailProvider;
    expect(memEmail.outbox).toHaveLength(1);
    expect(memEmail.outbox[0]!.to).toBe("maya@civicrecord.org");

    await queue.close();
  });

  it("retries transient job failures cleanly and tracks failed jobs", async () => {
    let attempts = 0;
    const queue = new InProcessJobQueue(
      async () => {
        attempts += 1;
        if (attempts < 2) {
          throw new Error("Transient failure");
        }
        return { ok: true, detail: "Succeeded on retry" };
      },
      { defaultMaxAttempts: 3, retryDelayMs: 5 }
    );

    const job = await queue.enqueue({
      kind: "index-entry",
      entryId: SEED_IDS.entries.calloway2021Interview,
    });
    await queue.drain();

    const finished = await queue.getJob(job.id);
    expect(finished?.status).toBe("completed");
    expect(finished?.attempts).toBe(2);
    await queue.close();
  });

  it("activates RedisJobQueueAdapter when redisUrl is configured and delegates to BullMQ transport", async () => {
    const addMock = vi.fn(async (_name: string, _data: unknown, opts?: { jobId?: string }) => ({
      id: opts?.jobId ?? "redis-job-1",
    }));
    const transport: RedisBullMqTransport = {
      add: addMock,
      close: vi.fn(async () => {}),
    };

    const queue = createJobQueue(async () => ({ ok: true, detail: "ok" }), {
      redisUrl: "redis://localhost:6379",
      redisTransport: transport,
    });

    expect(queue.mode).toBe("redis");
    expect(queue).toBeInstanceOf(RedisJobQueueAdapter);

    const enqueued = await queue.enqueue({
      kind: "index-entry",
      entryId: SEED_IDS.entries.calloway2021Interview,
    });
    expect(addMock).toHaveBeenCalledTimes(1);
    expect((await queue.getJob(enqueued.id))?.status).toBe("queued");

    await queue.close();
  });

  it("supports backwards-compatible processWorkerJob helper", async () => {
    const repo = makeRepo();
    const res = await processWorkerJob(
      { kind: "audio.generate", threadId: SEED_IDS.threads.rentPricingSoftware },
      repo
    );
    expect(res.ok).toBe(true);
    expect(res.detail).toContain("Synthesized");
  });
});
