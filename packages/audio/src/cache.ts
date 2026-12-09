import type {
  AudioScriptChunk,
  BuiltAudioScript,
  SynthesizedChunkAudio,
  SynthesizedChunkResult,
  SynthesizedScriptAudio,
  TtsProvider,
} from "./types.js";
import { stitchWavBuffers } from "./wav.js";

export interface CachedChunkRecord {
  chunkKey: string;
  entryId?: string;
  audio: Uint8Array;
  duration_s: number;
  mime: string;
  cachedAt: string;
}

/**
 * Granular chunk-level audio cache keyed by `version_hash` / `chunkKey` + `voice_set`.
 * Editing a single entry invalidates ONLY that entry's chunks (Acceptance Test E2).
 */
export class AudioChunkCache {
  private readonly store = new Map<string, CachedChunkRecord>();
  private readonly entryKeys = new Map<string, Set<string>>();

  get(chunkKey: string): CachedChunkRecord | null {
    return this.store.get(chunkKey) ?? null;
  }

  set(
    chunkKey: string,
    value: SynthesizedChunkResult,
    entryId?: string
  ): CachedChunkRecord {
    const rec: CachedChunkRecord = {
      chunkKey,
      entryId,
      audio: value.audio,
      duration_s: value.duration_s,
      mime: value.mime,
      cachedAt: new Date().toISOString(),
    };
    this.store.set(chunkKey, rec);
    if (entryId) {
      const set = this.entryKeys.get(entryId) ?? new Set<string>();
      set.add(chunkKey);
      this.entryKeys.set(entryId, set);
    }
    return rec;
  }

  has(chunkKey: string): boolean {
    return this.store.has(chunkKey);
  }

  /**
   * Invalidates ONLY chunks belonging to `entryId`. All other entries remain cached.
   */
  invalidateEntry(entryId: string): number {
    const keys = this.entryKeys.get(entryId);
    if (!keys) return 0;
    let removed = 0;
    for (const k of keys) {
      if (this.store.delete(k)) removed += 1;
    }
    this.entryKeys.delete(entryId);
    return removed;
  }

  clear(): void {
    this.store.clear();
    this.entryKeys.clear();
  }

  size(): number {
    return this.store.size;
  }
}

/**
 * Synthesizes a BuiltAudioScript using an AudioChunkCache so unchanged passages/notes
 * are reused directly from cache while only modified/new chunks invoke the TTS provider.
 */
export async function synthesizeScriptWithCache(
  script: BuiltAudioScript,
  provider: TtsProvider,
  cache: AudioChunkCache
): Promise<SynthesizedScriptAudio> {
  const chunkAudios: SynthesizedChunkAudio[] = [];
  const updatedChunks: AudioScriptChunk[] = [];
  let cursorS = 0;
  let hits = 0;
  let misses = 0;
  let mime = "audio/wav";

  for (const chunk of script.chunks) {
    const cached = cache.get(chunk.chunkKey);
    let audio: Uint8Array;
    let durationS: number;
    let chunkMime: string;
    let cacheHit = false;

    if (cached) {
      audio = cached.audio;
      durationS = cached.duration_s;
      chunkMime = cached.mime;
      cacheHit = true;
      hits += 1;
    } else {
      const synthesized = await provider.synthesizeChunk(chunk, script.voice_set);
      cache.set(chunk.chunkKey, synthesized, chunk.entryId);
      audio = synthesized.audio;
      durationS = synthesized.duration_s;
      chunkMime = synthesized.mime;
      misses += 1;
    }

    mime = chunkMime;
    const timedChunk: AudioScriptChunk = {
      ...chunk,
      start_s: Math.round(cursorS * 100) / 100,
      end_s: Math.round((cursorS + durationS) * 100) / 100,
    };
    cursorS += durationS;

    updatedChunks.push(timedChunk);
    chunkAudios.push({
      chunk: timedChunk,
      audio,
      duration_s: durationS,
      mime: chunkMime,
      cacheHit,
    });
  }

  const combinedAudio =
    mime === "audio/wav"
      ? stitchWavBuffers(chunkAudios.map((c) => c.audio))
      : concatBytes(chunkAudios.map((c) => c.audio));

  return {
    version_hash: script.version_hash,
    voice_set: script.voice_set,
    mime,
    duration_s: Math.round(cursorS * 100) / 100,
    audio: combinedAudio,
    chunks: updatedChunks,
    chunkAudios,
    cacheStats: {
      hits,
      misses,
      total: chunkAudios.length,
    },
  };
}

function concatBytes(buffers: Uint8Array[]): Uint8Array {
  const total = buffers.reduce((sum, b) => sum + b.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const b of buffers) {
    out.set(b, offset);
    offset += b.byteLength;
  }
  return out;
}
