import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  generateUuidV7,
  RepositoryError,
  searchModeSchema,
  upsertPronunciationsRequestSchema,
  type AudioChunk,
  type GeneratedAudio,
} from "@common-thread/schema";
import {
  buildEntryAudioScript,
  buildResponseAudioScript,
  buildThreadAudioScript,
  synthesizeScriptWithCache,
  type BuiltAudioScript,
} from "@common-thread/audio";
import {
  generateSuggestedQuestions,
  searchRecords,
} from "@common-thread/search";
import { resolveActor, type ApiContext } from "../context.js";
import { synthesizeChunkWav } from "../wav.js";

const extendedAudioRequestSchema = z.object({
  target_type: z.enum(["hub", "thread", "entry", "response", "compare"]),
  target_id: z.string().min(1),
  voice_set: z.string().default("default-3voice"),
  compare_a: z.string().optional(),
  compare_b: z.string().optional(),
});

export function registerSearchAndAudioRoutes(
  app: FastifyInstance,
  ctx: ApiContext
) {
  app.get<{
    Querystring: {
      q?: string;
      scope?: string;
      mode?: string;
      includeNotes?: string;
      limit?: string;
    };
  }>("/v1/search", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const q = (req.query.q ?? "").trim();
    if (!q) {
      throw new RepositoryError(
        "INVALID_QUERY",
        "Query parameter 'q' is required.",
        400
      );
    }
    const modeParsed = searchModeSchema.safeParse(req.query.mode ?? "auto");
    const mode = modeParsed.success ? modeParsed.data : "auto";
    const includeNotes = req.query.includeNotes !== "false";
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));

    const result = searchRecords(ctx.repo, actor, {
      query: q,
      scope: req.query.scope,
      mode,
      includeNotes,
      limit,
    });

    return reply.send({
      ...result,
      message: result.matched ? undefined : result.noMatch?.message,
    });
  });

  app.get<{ Params: { id: string } }>(
    "/v1/hubs/:id/suggested-questions",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const hub = ctx.repo.getHub(req.params.id, actor);
      if (!hub) {
        throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
      }
      const questions =
        hub.suggested_questions.length > 0
          ? hub.suggested_questions.map((q) => ({
              ...q,
              label: "suggested" as const,
            }))
          : generateSuggestedQuestions(ctx.repo, hub.id, actor, 3);

      return reply.send({
        hub_id: hub.id,
        label: "suggested",
        questions,
      });
    }
  );

  // --- Audio Synthesis, Granular Chunk Cache & Playable WAV Chunks ---

  app.post("/v1/audio", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const input = extendedAudioRequestSchema.parse(req.body);

    let spaceId: string;
    let builtScript: BuiltAudioScript | null = null;
    let fallbackChunks: AudioChunk[] = [];
    let versionHash = "";
    let durationS = 0;
    const storedTargetType: "hub" | "thread" | "entry" =
      input.target_type === "hub" ||
      input.target_type === "thread" ||
      input.target_type === "entry"
        ? input.target_type
        : "entry";
    let storedTargetId = input.target_id;

    if (input.target_type === "thread") {
      const detail = ctx.repo.getThreadDetail(input.target_id, actor);
      if (!detail) {
        throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
      }
      spaceId = detail.space.id;

      // Return seeded or previously cached audio when target hasn't been invalidated
      const invalidated = ctx.invalidatedAudioTargets.has(
        `thread:${input.target_id}`
      );
      if (!invalidated) {
        const snapshot = ctx.repo.getSnapshot();
        const existingSeeded = snapshot.generated_audio.find(
          (a) =>
            a.target_type === "thread" &&
            a.target_id === input.target_id &&
            a.voice_set === input.voice_set &&
            a.deleted_at === null
        );
        if (existingSeeded) {
          return reply.send({
            ...existingSeeded,
            cached: true,
            chunk_urls: existingSeeded.chunks.map(
              (_, i) => `/v1/audio/${existingSeeded.id}/chunk/${i}`
            ),
          });
        }
      }

      const pronunciations = ctx.repo.getPronunciations(spaceId);
      builtScript = buildThreadAudioScript(detail, pronunciations, {
        voiceSet: input.voice_set,
      });
      versionHash = builtScript.version_hash;
      durationS = builtScript.estimated_duration_s;
    } else if (input.target_type === "entry") {
      const resolved = ctx.repo.getEntry(input.target_id, actor);
      if (!resolved) {
        throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
      }
      spaceId = resolved.entry.space_id;
      const pronunciations = ctx.repo.getPronunciations(spaceId);
      builtScript = buildEntryAudioScript(resolved, pronunciations, {
        voiceSet: input.voice_set,
      });
      versionHash = builtScript.version_hash;
      durationS = builtScript.estimated_duration_s;
    } else if (input.target_type === "response") {
      const resp = ctx.repo.getResponse(input.target_id, actor);
      if (!resp) {
        throw new RepositoryError("NOT_FOUND", "Response not found.", 404);
      }
      spaceId = resp.space.id;
      storedTargetId = resp.response.id;
      const threadDetail = resp.thread
        ? ctx.repo.getThreadDetail(resp.thread.id, actor)
        : null;
      const responseBody =
        threadDetail?.entries[0]?.current_version?.body ??
        resp.thread?.summary ??
        resp.response.anchor_snapshot_text;
      const pronunciations = ctx.repo.getPronunciations(spaceId);
      builtScript = buildResponseAudioScript(
        { responseWithFlag: resp, responseBody },
        pronunciations,
        { voiceSet: input.voice_set }
      );
      versionHash = builtScript.version_hash;
      durationS = builtScript.estimated_duration_s;
    } else if (input.target_type === "compare") {
      const [rawA, rawB] =
        input.compare_a && input.compare_b
          ? [input.compare_a, input.compare_b]
          : input.target_id.split("|");
      if (!rawA || !rawB) {
        throw new RepositoryError(
          "INVALID_QUERY",
          "Compare audio requires compare_a and compare_b.",
          400
        );
      }
      const entryA = ctx.repo.getEntry(rawA.replace(/^(entry|passage):/, ""), actor);
      const passageA = !entryA
        ? ctx.repo.getPassage(rawA.replace(/^passage:/, ""), actor)
        : null;
      const entryB = ctx.repo.getEntry(rawB.replace(/^(entry|passage):/, ""), actor);
      const passageB = !entryB
        ? ctx.repo.getPassage(rawB.replace(/^passage:/, ""), actor)
        : null;
      if ((!entryA && !passageA) || (!entryB && !passageB)) {
        throw new RepositoryError("NOT_FOUND", "Compare target not found.", 404);
      }
      const textA = passageA?.text ?? entryA?.current_version?.body ?? "";
      const textB = passageB?.text ?? entryB?.current_version?.body ?? "";
      spaceId =
        entryA?.entry.space_id ??
        entryB?.entry.space_id ??
        ctx.repo.getSnapshot().spaces[0]!.id;
      storedTargetId = entryA?.entry.id ?? generateUuidV7();
      fallbackChunks = [
        { index: 0, voice: "source", speaker: "Earlier record", text: textA, start_s: 0, end_s: 4 },
        { index: 1, voice: "narrator", speaker: "Compare marker", text: "Compared with later record.", start_s: 4, end_s: 6 },
        { index: 2, voice: "source", speaker: "Later record", text: textB, start_s: 6, end_s: 10 },
      ];
      durationS = 10;
      versionHash = `sha256:${createHash("sha256")
        .update(`compare:${rawA}:${rawB}:${textA}:${textB}`)
        .digest("hex")
        .slice(0, 24)}`;
    } else {
      const graph = ctx.repo.getHubGraph(input.target_id, actor);
      if (!graph) {
        throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
      }
      spaceId = graph.space.id;
      const summaryText = `${graph.hub.title}. ${graph.hub.summary}`;
      fallbackChunks = [
        {
          index: 0,
          voice: "narrator",
          speaker: graph.space.name,
          text: summaryText,
          start_s: 0,
          end_s: 5,
        },
      ];
      durationS = 5;
      versionHash = `sha256:${createHash("sha256")
        .update(`${graph.hub.id}:${summaryText}`)
        .digest("hex")
        .slice(0, 24)}`;
    }

    // Check cache by version_hash — cached audio playback is ALWAYS unlimited on Free plan!
    const cached = ctx.repo.findCachedAudio(
      storedTargetType,
      storedTargetId,
      versionHash,
      input.voice_set
    );
    if (cached) {
      return reply.send({
        ...cached,
        cached: true,
        chunk_urls: cached.chunks.map(
          (_, i) => `/v1/audio/${cached.id}/chunk/${i}`
        ),
      });
    }

    // Synthesize using @common-thread/audio LocalSyntheticTtsProvider + AudioChunkCache
    let chunks: AudioChunk[] = fallbackChunks;
    let synthesizedBuffers: Buffer[] = [];
    let cacheStats: { hits: number; misses: number } | undefined;

    if (builtScript) {
      const synthesized = await synthesizeScriptWithCache(
        builtScript,
        ctx.audioTts,
        ctx.audioCache
      );
      chunks = synthesized.chunks.map((c) => ({
        index: c.index,
        voice: c.voice,
        speaker: c.speaker,
        text: c.text,
        start_s: c.start_s,
        end_s: c.end_s,
        ref_type: c.ref_type,
        ref_id: c.ref_id,
      }));
      durationS = synthesized.duration_s;
      synthesizedBuffers = synthesized.chunkAudios.map((ca) =>
        Buffer.from(ca.audio)
      );
      cacheStats = synthesized.cacheStats;
    }

    const now = new Date().toISOString();
    const audioId = generateUuidV7();
    const audioRecord: GeneratedAudio = {
      id: audioId,
      target_type: storedTargetType,
      target_id: storedTargetId,
      version_hash: versionHash,
      voice_set: input.voice_set,
      storage_key: `audio/${spaceId}/${audioId}.wav`,
      duration_s: durationS,
      chunks,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };

    // Enforces Free plan daily cap on NEW synthetic generation inside saveGeneratedAudio
    const saved = ctx.repo.saveGeneratedAudio(audioRecord, spaceId, true);
    ctx.invalidatedAudioTargets.delete(`${input.target_type}:${input.target_id}`);

    saved.chunks.forEach((chunk, idx) => {
      const wav = synthesizedBuffers[idx] ?? synthesizeChunkWav(chunk);
      ctx.audioChunkBuffers.set(`${saved.id}:${idx}`, wav);
    });

    return reply.status(201).send({
      ...saved,
      cached: false,
      cache_stats: cacheStats,
      chunk_urls: saved.chunks.map((_, i) => `/v1/audio/${saved.id}/chunk/${i}`),
    });
  });

  app.get<{ Params: { id: string } }>("/v1/audio/:id", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    const audio = ctx.repo.getGeneratedAudio(req.params.id);
    if (!audio) {
      throw new RepositoryError("NOT_FOUND", "Audio briefing not found.", 404);
    }

    if (audio.target_type === "thread") {
      if (!ctx.repo.getThreadDetail(audio.target_id, actor)) {
        throw new RepositoryError("NOT_FOUND", "Audio briefing not found.", 404);
      }
    } else if (audio.target_type === "entry") {
      if (!ctx.repo.getEntry(audio.target_id, actor)) {
        throw new RepositoryError("NOT_FOUND", "Audio briefing not found.", 404);
      }
    } else if (audio.target_type === "hub") {
      if (!ctx.repo.getHub(audio.target_id, actor)) {
        throw new RepositoryError("NOT_FOUND", "Audio briefing not found.", 404);
      }
    }

    return reply.send({
      ...audio,
      chunk_urls: audio.chunks.map((_, i) => `/v1/audio/${audio.id}/chunk/${i}`),
    });
  });

  app.get<{ Params: { id: string; chunkIdx: string } }>(
    "/v1/audio/:id/chunk/:chunkIdx",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const audio = ctx.repo.getGeneratedAudio(req.params.id);
      if (!audio) {
        throw new RepositoryError("NOT_FOUND", "Audio briefing not found.", 404);
      }
      if (
        audio.target_type === "thread" &&
        !ctx.repo.getThreadDetail(audio.target_id, actor)
      ) {
        throw new RepositoryError("NOT_FOUND", "Audio briefing not found.", 404);
      }

      const idx = Number(req.params.chunkIdx);
      const chunk = Number.isInteger(idx) ? audio.chunks[idx] : undefined;
      if (!chunk) {
        throw new RepositoryError("NOT_FOUND", "Audio chunk not found.", 404);
      }

      const cacheKey = `${audio.id}:${idx}`;
      let wav = ctx.audioChunkBuffers.get(cacheKey);
      if (!wav) {
        wav = synthesizeChunkWav(chunk);
        ctx.audioChunkBuffers.set(cacheKey, wav);
      }

      reply.header("Content-Type", "audio/wav");
      reply.header("Content-Length", String(wav.length));
      reply.header("Accept-Ranges", "bytes");
      reply.header("Cache-Control", "public, max-age=3600");
      return reply.send(wav);
    }
  );

  app.get<{ Params: { id: string } }>(
    "/v1/spaces/:id/pronunciations",
    async (req, reply) => {
      const items = ctx.repo.getPronunciations(req.params.id);
      return reply.send({ space_id: req.params.id, items });
    }
  );

  app.put<{ Params: { id: string } }>(
    "/v1/spaces/:id/pronunciations",
    async (req, reply) => {
      const actor = resolveActor(ctx, req);
      const { overrides } = upsertPronunciationsRequestSchema.parse(req.body);
      const items = ctx.repo.upsertPronunciations(req.params.id, overrides, actor);
      return reply.send({ space_id: req.params.id, items });
    }
  );
}
