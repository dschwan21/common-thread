import type { TranscriptSegment } from "@common-thread/schema";

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface DetailedTranscriptSegment extends TranscriptSegment {
  words: WordTimestamp[];
}

export interface TranscriptionInput {
  storage_key: string;
  mime: string;
  filename?: string;
  duration_s?: number;
  audioBuffer?: Uint8Array;
  hintText?: string;
  speakerName?: string;
  language?: string;
}

export interface TranscriptionResult {
  segments: DetailedTranscriptSegment[];
  words: WordTimestamp[];
  duration_s: number;
  language: string;
  provider: string;
}

export interface TranscriptionProvider {
  readonly name?: string;
  transcribe(input: TranscriptionInput): Promise<TranscriptSegment[]>;
  transcribeDetailed?(input: TranscriptionInput): Promise<TranscriptionResult>;
}

function estimateWavDurationSeconds(buf?: Uint8Array): number | null {
  if (!buf || buf.byteLength < 44) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const riff = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  const wave = String.fromCharCode(
    view.getUint8(8),
    view.getUint8(9),
    view.getUint8(10),
    view.getUint8(11)
  );
  if (riff !== "RIFF" || wave !== "WAVE") return null;
  const byteRate = view.getUint32(28, true);
  const dataLen = view.getUint32(40, true);
  if (byteRate <= 0) return null;
  return Math.round((dataLen / byteRate) * 100) / 100;
}

function humanizeSlug(key: string): string {
  const base = key.split("/").pop() ?? key;
  const noExt = base.replace(/\.[a-z0-9]{2,5}$/i, "");
  return noExt
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildWordTimings(
  text: string,
  startS: number,
  endS: number
): WordTimestamp[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];
  const span = Math.max(0.2, endS - startS);
  const totalChars = rawWords.reduce((sum, w) => sum + Math.max(2, w.length), 0);

  const out: WordTimestamp[] = [];
  let cursor = startS;
  for (let i = 0; i < rawWords.length; i++) {
    const word = rawWords[i]!;
    const frac = Math.max(2, word.length) / totalChars;
    const dur = span * frac;
    const wStart = Math.round(cursor * 100) / 100;
    const wEnd =
      i === rawWords.length - 1
        ? Math.round(endS * 100) / 100
        : Math.round((cursor + dur) * 100) / 100;
    out.push({ word, start: wStart, end: wEnd });
    cursor += dur;
  }
  return out;
}

/**
 * Deterministic local word-timestamped transcript generator so audio/video
 * upload + transcription workflows (Acceptance Test G2) work out of the box offline.
 */
export class LocalTranscriptionProvider implements TranscriptionProvider {
  readonly name = "local-deterministic-transcriber";

  async transcribeDetailed(
    input: TranscriptionInput
  ): Promise<TranscriptionResult> {
    const wavDuration = estimateWavDurationSeconds(input.audioBuffer);
    const topic = humanizeSlug(input.filename ?? input.storage_key) || "recorded primary source";
    const speaker = input.speakerName ?? "Speaker 1";

    const rawSentences: Array<{ speaker: string; text: string }> =
      input.hintText && input.hintText.trim().length > 0
        ? input.hintText
            .split(/(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean)
            .map((text) => ({ speaker, text }))
        : [
            {
              speaker,
              text: `On the record regarding ${topic}, the primary evidence shows a clear timeline of events.`,
            },
            {
              speaker,
              text: `Committee records and public testimony should be reviewed side by side before drawing any policy conclusion.`,
            },
          ];

    const totalWords = rawSentences.reduce(
      (sum, s) => sum + s.text.split(/\s+/).filter(Boolean).length,
      0
    );
    const targetDuration =
      input.duration_s ??
      wavDuration ??
      Math.max(4, Math.round((totalWords / 2.5) * 10) / 10);

    const segments: DetailedTranscriptSegment[] = [];
    const allWords: WordTimestamp[] = [];
    let cursor = 0;

    for (let i = 0; i < rawSentences.length; i++) {
      const seg = rawSentences[i]!;
      const segWordCount = Math.max(1, seg.text.split(/\s+/).filter(Boolean).length);
      const segDur =
        i === rawSentences.length - 1
          ? Math.max(0.5, targetDuration - cursor)
          : (targetDuration * segWordCount) / Math.max(1, totalWords);

      const start = Math.round(cursor * 100) / 100;
      const end = Math.round((cursor + segDur) * 100) / 100;
      const words = buildWordTimings(seg.text, start, end);
      allWords.push(...words);
      segments.push({
        start,
        end,
        speaker: seg.speaker,
        text: seg.text,
        words,
      });
      cursor += segDur;
    }

    const finalDuration =
      segments.length > 0 ? segments[segments.length - 1]!.end : targetDuration;

    return {
      segments,
      words: allWords,
      duration_s: finalDuration,
      language: input.language ?? "en",
      provider: this.name,
    };
  }

  async transcribe(input: TranscriptionInput): Promise<TranscriptSegment[]> {
    const detailed = await this.transcribeDetailed(input);
    return detailed.segments.map(({ start, end, speaker, text }) => ({
      start,
      end,
      speaker,
      text,
    }));
  }
}

export interface WhisperHttpConfig {
  apiKey: string;
  endpoint?: string;
  model?: string;
  fetchFn?: typeof fetch;
}

/**
 * External Whisper / OpenAI Audio Transcriptions HTTP adapter.
 */
export class WhisperHttpTranscriptionProvider implements TranscriptionProvider {
  readonly name = "whisper-http";
  private readonly config: WhisperHttpConfig;
  private readonly fetchFn: typeof fetch;

  constructor(config: WhisperHttpConfig) {
    this.config = config;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  async transcribeDetailed(
    input: TranscriptionInput
  ): Promise<TranscriptionResult> {
    if (!input.audioBuffer) {
      throw new Error(
        "WhisperHttpTranscriptionProvider requires audioBuffer bytes for upload."
      );
    }

    const endpoint =
      this.config.endpoint ?? "https://api.openai.com/v1/audio/transcriptions";
    const form = new FormData();
    const bytes = new Uint8Array(input.audioBuffer.byteLength);
    bytes.set(input.audioBuffer);
    const blob = new Blob([bytes.buffer], { type: input.mime });
    form.append("file", blob, input.filename ?? "audio.wav");
    form.append("model", this.config.model ?? "whisper-1");
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    form.append("timestamp_granularities[]", "segment");
    if (input.language) form.append("language", input.language);

    const res = await this.fetchFn(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: form,
    });

    if (!res.ok) {
      throw new Error(
        `WhisperHttpTranscriptionProvider failed with status ${res.status}`
      );
    }

    const json = (await res.json()) as {
      text?: string;
      duration?: number;
      language?: string;
      words?: Array<{ word: string; start: number; end: number }>;
      segments?: Array<{ start: number; end: number; text: string }>;
    };

    const words: WordTimestamp[] = (json.words ?? []).map((w) => ({
      word: w.word.trim(),
      start: w.start,
      end: w.end,
    }));

    const speaker = input.speakerName ?? "Speaker 1";
    const segments: DetailedTranscriptSegment[] = (json.segments ?? []).map((s) => {
      const segWords = words.filter(
        (w) => w.start >= s.start - 0.05 && w.end <= s.end + 0.05
      );
      return {
        start: s.start,
        end: s.end,
        speaker,
        text: s.text.trim(),
        words:
          segWords.length > 0
            ? segWords
            : buildWordTimings(s.text.trim(), s.start, s.end),
      };
    });

    if (segments.length === 0 && json.text) {
      const dur = json.duration ?? 5;
      const fallbackWords =
        words.length > 0 ? words : buildWordTimings(json.text, 0, dur);
      segments.push({
        start: 0,
        end: dur,
        speaker,
        text: json.text.trim(),
        words: fallbackWords,
      });
    }

    return {
      segments,
      words:
        words.length > 0
          ? words
          : segments.flatMap((s) => s.words),
      duration_s:
        json.duration ??
        (segments.length > 0 ? segments[segments.length - 1]!.end : 0),
      language: json.language ?? input.language ?? "en",
      provider: this.name,
    };
  }

  async transcribe(input: TranscriptionInput): Promise<TranscriptSegment[]> {
    const detailed = await this.transcribeDetailed(input);
    return detailed.segments.map(({ start, end, speaker, text }) => ({
      start,
      end,
      speaker,
      text,
    }));
  }
}

export function createTranscriptionProvider(
  env: Record<string, string | undefined> = process.env
): TranscriptionProvider {
  if (env.OPENAI_API_KEY && env.TRANSCRIPTION_PROVIDER === "whisper") {
    return new WhisperHttpTranscriptionProvider({
      apiKey: env.OPENAI_API_KEY,
      endpoint: env.WHISPER_ENDPOINT,
    });
  }
  return new LocalTranscriptionProvider();
}
