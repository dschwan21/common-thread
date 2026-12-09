import type { AudioChunk } from "@common-thread/schema";

export type VoiceProfile =
  | "voice_a_source"
  | "voice_b_author"
  | "voice_b_heading"
  | "voice_c_reply_flag";

export type ToneCue =
  | "none"
  | "quote_start_end"
  | "compare_marker"
  | "reply_flag_intro";

export interface AudioScriptChunk extends AudioChunk {
  voiceProfile: VoiceProfile;
  toneCue: ToneCue;
  spokenText: string;
  contentHash: string;
  chunkKey: string;
  entryId?: string;
  entryVersionId?: string;
}

export interface BuiltAudioScript {
  version_hash: string;
  voice_set: string;
  estimated_duration_s: number;
  chunks: AudioScriptChunk[];
  entryChunkKeys: Record<string, string[]>;
}

export interface AudioScriptOptions {
  voiceSet?: string;
  authorNamesById?: Record<string, string>;
  defaultAuthorName?: string;
}

export interface SynthesizedChunkResult {
  audio: Uint8Array;
  duration_s: number;
  mime: string;
}

export interface SynthesizedChunkAudio {
  chunk: AudioScriptChunk;
  audio: Uint8Array;
  duration_s: number;
  mime: string;
  cacheHit: boolean;
}

export interface SynthesizedScriptAudio {
  version_hash: string;
  voice_set: string;
  mime: string;
  duration_s: number;
  audio: Uint8Array;
  chunks: AudioScriptChunk[];
  chunkAudios: SynthesizedChunkAudio[];
  cacheStats: {
    hits: number;
    misses: number;
    total: number;
  };
}

export interface TtsProvider {
  readonly name: string;
  synthesizeChunk(
    chunk: AudioScriptChunk,
    voiceSet: string
  ): Promise<SynthesizedChunkResult>;
  synthesizeScript(script: BuiltAudioScript): Promise<SynthesizedScriptAudio>;
}
