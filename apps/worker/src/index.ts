import type { CommonThreadRepository } from "@common-thread/schema";
import { buildThreadAudioScript } from "@common-thread/audio";
import { createLocalDevProviders, type ProviderRegistry } from "@common-thread/providers";

export type WorkerJob =
  | { kind: "index.entry"; entryId: string }
  | { kind: "audio.generate"; threadId: string; voiceSet?: string }
  | { kind: "capture.ocr"; entryId: string };

export async function processWorkerJob(
  job: WorkerJob,
  repo: CommonThreadRepository,
  providers: ProviderRegistry = createLocalDevProviders()
): Promise<{ ok: boolean; detail: string }> {
  switch (job.kind) {
    case "audio.generate": {
      const detail = repo.getThreadDetail(job.threadId, { userId: null });
      if (!detail) {
        return { ok: false, detail: `Thread ${job.threadId} not found` };
      }
      const pronunciations = repo.getPronunciations(detail.space.id);
      const script = buildThreadAudioScript(detail, pronunciations);
      const synth = await providers.tts.synthesize({
        chunks: script.chunks,
        voiceSet: job.voiceSet ?? "default-3voice",
      });
      return {
        ok: true,
        detail: `Synthesized ${script.chunks.length} chunks (${synth.duration_s}s)`,
      };
    }
    case "index.entry":
    case "capture.ocr":
      return { ok: true, detail: `Processed ${job.kind} for ${job.entryId}` };
  }
}
