import { AudioChunkCache, synthesizeScriptWithCache } from "./cache.js";
import type {
  AudioScriptChunk,
  BuiltAudioScript,
  SynthesizedChunkResult,
  SynthesizedScriptAudio,
  TtsProvider,
  VoiceProfile,
} from "./types.js";
import {
  DEFAULT_SAMPLE_RATE,
  encodePcm16Wav,
  parseWavHeader,
  synthesizePcmSamples,
} from "./wav.js";

export interface LocalSyntheticTtsOptions {
  sampleRate?: number;
  maxChunkSeconds?: number;
}

/**
 * Implementation 1: Zero-dependency real playable PCM/WAV synthesizer producing
 * distinct acoustic profiles for Voice A (source + chime cues), Voice B (author/headings),
 * and Voice C (reply flags). Synthesizes in < 50ms with zero external API keys!
 */
export class LocalSyntheticTtsProvider implements TtsProvider {
  readonly name = "local-synthetic-wav";
  private readonly sampleRate: number;
  private readonly maxChunkSeconds: number;

  constructor(options: LocalSyntheticTtsOptions = {}) {
    this.sampleRate = options.sampleRate ?? DEFAULT_SAMPLE_RATE;
    this.maxChunkSeconds = options.maxChunkSeconds ?? 2.0;
  }

  async synthesizeChunk(
    chunk: AudioScriptChunk,
    _voiceSet: string
  ): Promise<SynthesizedChunkResult> {
    const { pcm, sampleRate, duration_s } = synthesizePcmSamples({
      text: chunk.spokenText,
      voiceProfile: chunk.voiceProfile,
      toneCue: chunk.toneCue,
      sampleRate: this.sampleRate,
      maxBodySeconds: this.maxChunkSeconds,
    });
    const audio = encodePcm16Wav(pcm, sampleRate);
    return {
      audio,
      duration_s,
      mime: "audio/wav",
    };
  }

  async synthesizeScript(
    script: BuiltAudioScript
  ): Promise<SynthesizedScriptAudio> {
    const ephemeralCache = new AudioChunkCache();
    return synthesizeScriptWithCache(script, this, ephemeralCache);
  }
}

export interface HttpTtsProviderConfig {
  provider: "openai" | "elevenlabs" | "custom";
  apiKey: string;
  endpoint?: string;
  model?: string;
  voiceMap?: Partial<Record<VoiceProfile, string>>;
  format?: "wav" | "mp3";
  fetchFn?: typeof fetch;
}

const DEFAULT_OPENAI_VOICES: Record<VoiceProfile, string> = {
  voice_a_source: "onyx",
  voice_b_author: "nova",
  voice_b_heading: "alloy",
  voice_c_reply_flag: "echo",
};

const DEFAULT_ELEVENLABS_VOICES: Record<VoiceProfile, string> = {
  voice_a_source: "21m00Tcm4TlvDq8ikWAM",
  voice_b_author: "AZnzlk1XvdvUeBnXmlld",
  voice_b_heading: "EXAVITQu4vr4xnSDxMaL",
  voice_c_reply_flag: "ErXwobaYiN019PkySvjV",
};

/**
 * Implementation 2: Configurable external HTTP TTS adapter supporting
 * OpenAI Speech API, ElevenLabs, or a custom TTS endpoint when API keys are set.
 */
export class HttpTtsProvider implements TtsProvider {
  readonly name: string;
  private readonly config: HttpTtsProviderConfig;
  private readonly fetchFn: typeof fetch;

  constructor(config: HttpTtsProviderConfig) {
    this.config = config;
    this.name = `http-tts-${config.provider}`;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  private resolveVoiceId(profile: VoiceProfile): string {
    if (this.config.voiceMap?.[profile]) {
      return this.config.voiceMap[profile]!;
    }
    if (this.config.provider === "elevenlabs") {
      return DEFAULT_ELEVENLABS_VOICES[profile];
    }
    return DEFAULT_OPENAI_VOICES[profile];
  }

  async synthesizeChunk(
    chunk: AudioScriptChunk,
    _voiceSet: string
  ): Promise<SynthesizedChunkResult> {
    const voiceId = this.resolveVoiceId(chunk.voiceProfile);
    const format = this.config.format ?? "wav";

    let url: string;
    let headers: Record<string, string>;
    let body: Record<string, unknown>;

    if (this.config.provider === "elevenlabs") {
      url =
        this.config.endpoint ??
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;
      headers = {
        "Content-Type": "application/json",
        "xi-api-key": this.config.apiKey,
        Accept: format === "wav" ? "audio/wav" : "audio/mpeg",
      };
      body = {
        text: chunk.spokenText,
        model_id: this.config.model ?? "eleven_monolingual_v1",
      };
    } else {
      url = this.config.endpoint ?? "https://api.openai.com/v1/audio/speech";
      headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      };
      body = {
        model: this.config.model ?? "tts-1",
        voice: voiceId,
        input: chunk.spokenText,
        response_format: format,
      };
    }

    const res = await this.fetchFn(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(
        `HttpTtsProvider (${this.config.provider}) failed with status ${res.status}`
      );
    }

    const arrayBuf = await res.arrayBuffer();
    const audio = new Uint8Array(arrayBuf);
    const mime = format === "wav" ? "audio/wav" : "audio/mpeg";
    const wavInfo = format === "wav" ? parseWavHeader(audio) : null;
    const duration_s =
      wavInfo?.duration_s ??
      Math.max(0.5, Math.round((chunk.end_s - chunk.start_s) * 100) / 100);

    return { audio, duration_s, mime };
  }

  async synthesizeScript(
    script: BuiltAudioScript
  ): Promise<SynthesizedScriptAudio> {
    const ephemeralCache = new AudioChunkCache();
    return synthesizeScriptWithCache(script, this, ephemeralCache);
  }
}

export function createTtsProvider(env: Record<string, string | undefined> = process.env): TtsProvider {
  if (env.TTS_ENDPOINT && env.TTS_API_KEY) {
    return new HttpTtsProvider({
      provider: "custom",
      endpoint: env.TTS_ENDPOINT,
      apiKey: env.TTS_API_KEY,
    });
  }
  if (env.OPENAI_API_KEY && env.TTS_PROVIDER === "openai") {
    return new HttpTtsProvider({
      provider: "openai",
      apiKey: env.OPENAI_API_KEY,
    });
  }
  if (env.ELEVENLABS_API_KEY && env.TTS_PROVIDER === "elevenlabs") {
    return new HttpTtsProvider({
      provider: "elevenlabs",
      apiKey: env.ELEVENLABS_API_KEY,
    });
  }
  return new LocalSyntheticTtsProvider();
}
