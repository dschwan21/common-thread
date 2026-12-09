import {
  generateUuidV7,
  type CommonThreadRepository,
  type GeneratedAudio,
  type SearchDocument,
} from "@common-thread/schema";
import { buildSearchDocumentsForEntry } from "@common-thread/search";
import {
  AudioChunkCache,
  LocalSyntheticTtsProvider,
  buildEntryAudioScript,
  buildThreadAudioScript,
  synthesizeScriptWithCache,
  type TtsProvider,
} from "@common-thread/audio";
import {
  createLocalDevProviders,
  type ProviderRegistry,
} from "@common-thread/providers";
import type { JobResult, WorkerJob } from "./types.js";

export interface WorkerContext {
  repo: CommonThreadRepository;
  providers: ProviderRegistry;
  ttsProvider: TtsProvider;
  audioCache: AudioChunkCache;
  indexedDocuments: Map<string, SearchDocument[]>;
}

export interface CreateWorkerContextOptions {
  providers?: ProviderRegistry;
  ttsProvider?: TtsProvider;
  audioCache?: AudioChunkCache;
}

export function createWorkerContext(
  repo: CommonThreadRepository,
  options: CreateWorkerContextOptions = {}
): WorkerContext {
  return {
    repo,
    providers: options.providers ?? createLocalDevProviders({ useMemoryStorage: true }),
    ttsProvider: options.ttsProvider ?? new LocalSyntheticTtsProvider(),
    audioCache: options.audioCache ?? new AudioChunkCache(),
    indexedDocuments: new Map<string, SearchDocument[]>(),
  };
}

export async function executeWorkerJob(
  job: WorkerJob,
  ctx: WorkerContext
): Promise<JobResult> {
  switch (job.kind) {
    case "index-entry":
    case "index.entry": {
      const docs = buildSearchDocumentsForEntry(ctx.repo, job.entryId);
      ctx.indexedDocuments.set(job.entryId, docs);
      // Editing/re-indexing an entry also invalidates only that entry's cached audio chunks
      const invalidatedAudioChunks = ctx.audioCache.invalidateEntry(job.entryId);
      return {
        ok: true,
        detail: `Indexed ${docs.length} search document(s) for entry ${job.entryId}`,
        data: {
          entryId: job.entryId,
          documentCount: docs.length,
          documentIds: docs.map((d) => d.id),
          invalidatedAudioChunks,
        },
      };
    }

    case "transcribe-media": {
      const stored = await ctx.providers.storage.get(job.storageKey);
      const transcriptionInput = {
        storage_key: job.storageKey,
        mime: job.mime,
        filename: job.filename,
        duration_s: job.duration_s,
        audioBuffer: stored?.data,
        speakerName: job.speakerName,
        hintText: job.hintText,
      };

      const detailed = ctx.providers.transcription.transcribeDetailed
        ? await ctx.providers.transcription.transcribeDetailed(transcriptionInput)
        : null;
      const segments = detailed
        ? detailed.segments
        : await ctx.providers.transcription.transcribe(transcriptionInput);

      return {
        ok: true,
        detail: `Transcribed ${segments.length} segment(s) for entry ${job.entryId}`,
        data: {
          entryId: job.entryId,
          storageKey: job.storageKey,
          segments,
          words: detailed?.words ?? [],
          duration_s:
            detailed?.duration_s ??
            (segments.length > 0 ? segments[segments.length - 1]!.end : 0),
        },
      };
    }

    case "generate-audio":
    case "audio.generate": {
      if (job.invalidateEntryId) {
        ctx.audioCache.invalidateEntry(job.invalidateEntryId);
      }

      const voiceSet = job.voiceSet ?? "default-3voice";
      const actor = { userId: job.actorUserId ?? null };
      const targetType =
        job.targetType ?? (job.entryId && !job.threadId ? "entry" : "thread");
      const targetId =
        job.targetId ?? (targetType === "entry" ? job.entryId : job.threadId);

      if (!targetId) {
        return {
          ok: false,
          detail: "generate-audio requires targetId (or threadId/entryId).",
        };
      }

      let spaceId: string;
      let script;
      if (targetType === "thread") {
        const detail = ctx.repo.getThreadDetail(targetId, actor);
        if (!detail) {
          return { ok: false, detail: `Thread ${targetId} not found or not visible` };
        }
        spaceId = detail.space.id;
        const pronunciations = ctx.repo.getPronunciations(spaceId);
        const snapshot = ctx.repo.getSnapshot();
        const authorNamesById: Record<string, string> = {};
        for (const u of snapshot.users) {
          authorNamesById[u.id] = u.display_name;
        }
        script = buildThreadAudioScript(detail, pronunciations, {
          voiceSet,
          authorNamesById,
          defaultAuthorName: detail.space.name,
        });
      } else {
        const entryDetail = ctx.repo.getEntry(targetId, actor);
        if (!entryDetail) {
          return { ok: false, detail: `Entry ${targetId} not found or not visible` };
        }
        spaceId = entryDetail.entry.space_id;
        const pronunciations = ctx.repo.getPronunciations(spaceId);
        script = buildEntryAudioScript(entryDetail, pronunciations, {
          voiceSet,
        });
      }

      const existingCached = ctx.repo.findCachedAudio(
        targetType,
        targetId,
        script.version_hash,
        voiceSet
      );
      if (existingCached) {
        return {
          ok: true,
          detail: `Reused cached audio ${existingCached.id} (${existingCached.chunks.length} chunks)`,
          data: {
            audioId: existingCached.id,
            storageKey: existingCached.storage_key,
            versionHash: existingCached.version_hash,
            duration_s: existingCached.duration_s,
            cacheHit: true,
          },
        };
      }

      const synth = await synthesizeScriptWithCache(
        script,
        ctx.ttsProvider,
        ctx.audioCache
      );

      const audioId = generateUuidV7();
      const baseStorageKey = `audio/${spaceId}/${targetType}-${targetId}-${script.version_hash.replace(/[^a-z0-9-]/gi, "_")}.wav`;
      await ctx.providers.storage.put(baseStorageKey, synth.audio, synth.mime);

      // Persist per-chunk WAVs so chunk streaming endpoints can serve individual chunks directly
      for (const chunkAudio of synth.chunkAudios) {
        const chunkKey = `audio/${spaceId}/${audioId}/chunk-${chunkAudio.chunk.index}.wav`;
        await ctx.providers.storage.put(chunkKey, chunkAudio.audio, chunkAudio.mime);
      }

      const now = new Date().toISOString();
      const record: GeneratedAudio = {
        id: audioId,
        target_type: targetType,
        target_id: targetId,
        version_hash: synth.version_hash,
        voice_set: synth.voice_set,
        storage_key: baseStorageKey,
        duration_s: synth.duration_s,
        chunks: synth.chunks.map((c) => ({
          index: c.index,
          voice: c.voice,
          speaker: c.speaker,
          text: c.text,
          start_s: c.start_s,
          end_s: c.end_s,
          ref_type: c.ref_type,
          ref_id: c.ref_id,
        })),
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };

      const isNewGeneration = synth.cacheStats.misses > 0;
      ctx.repo.saveGeneratedAudio(record, spaceId, isNewGeneration);

      return {
        ok: true,
        detail: `Synthesized ${synth.chunks.length} chunks (${synth.duration_s}s; cache hits=${synth.cacheStats.hits}, misses=${synth.cacheStats.misses})`,
        data: {
          audioId: record.id,
          storageKey: baseStorageKey,
          versionHash: synth.version_hash,
          duration_s: synth.duration_s,
          chunkCount: synth.chunks.length,
          cacheStats: synth.cacheStats,
        },
      };
    }

    case "send-notification": {
      const user = ctx.repo.getUserById(job.userId);
      const to = job.email ?? user?.email;
      if (!to) {
        return {
          ok: false,
          detail: `No email address found for user ${job.userId}`,
        };
      }

      if (ctx.providers.email.sendNotification) {
        await ctx.providers.email.sendNotification({
          to,
          subject: job.subject,
          text: job.text,
          html: job.html,
          metadata: {
            userId: job.userId,
            notificationKind: job.notificationKind ?? "general",
            ...(job.metadata ?? {}),
          },
        });
      }

      return {
        ok: true,
        detail: `Delivered notification "${job.subject}" to ${to}`,
        data: {
          userId: job.userId,
          to,
          subject: job.subject,
        },
      };
    }

    case "capture.ocr": {
      const storageKey = job.storageKey ?? `media/book-photo/${job.entryId}.jpg`;
      const extracted = await ctx.providers.bookPhoto.extractBookPassage({
        storage_key: storageKey,
        instruction: job.instruction,
      });
      return {
        ok: true,
        detail: `Extracted book passage for entry ${job.entryId} (confidence=${extracted.confidence})`,
        data: {
          entryId: job.entryId,
          text: extracted.text,
          confidence: extracted.confidence,
          crop_box: extracted.crop_box,
          suggested_citation: extracted.suggested_citation,
        },
      };
    }
  }
}

/**
 * Backwards-compatible single-job execution helper.
 */
export async function processWorkerJob(
  job: WorkerJob,
  repo: CommonThreadRepository,
  providers: ProviderRegistry = createLocalDevProviders({ useMemoryStorage: true })
): Promise<JobResult> {
  const ctx = createWorkerContext(repo, { providers });
  return executeWorkerJob(job, ctx);
}
