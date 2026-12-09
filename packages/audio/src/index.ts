import { createHash } from "node:crypto";
import type {
  AudioChunk,
  PronunciationOverride,
  ThreadDetailResponse,
} from "@common-thread/schema";

export interface BuiltAudioScript {
  version_hash: string;
  estimated_duration_s: number;
  chunks: AudioChunk[];
}

export function applyPronunciationOverrides(
  text: string,
  overrides: PronunciationOverride[]
): string {
  let result = text;
  for (const item of overrides) {
    const escaped = item.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(`\\b${escaped}\\b`, "gi"), item.phonetic);
  }
  return result;
}

/**
 * Builds a deterministic multi-voice audio script separating Author voice
 * from Primary Source voice (Principle 2) and computing a cacheable version_hash.
 */
export function buildThreadAudioScript(
  detail: ThreadDetailResponse,
  overrides: PronunciationOverride[] = []
): BuiltAudioScript {
  const chunks: AudioChunk[] = [];
  let cursorS = 0;

  const pushChunk = (
    voice: AudioChunk["voice"],
    speaker: string,
    rawText: string,
    ref_type?: AudioChunk["ref_type"],
    ref_id?: string
  ) => {
    const text = applyPronunciationOverrides(rawText.trim(), overrides);
    if (!text) return;
    const words = text.split(/\s+/).length;
    const dur = Math.max(1.5, Math.round((words / 2.6) * 10) / 10);
    chunks.push({
      index: chunks.length,
      voice,
      speaker,
      text,
      start_s: Math.round(cursorS * 10) / 10,
      end_s: Math.round((cursorS + dur) * 10) / 10,
      ref_type,
      ref_id,
    });
    cursorS += dur;
  };

  pushChunk(
    "narrator",
    "Common Thread",
    `${detail.thread.title}. ${detail.thread.summary}`,
    "thread",
    detail.thread.id
  );

  for (const note of detail.notes) {
    pushChunk("author", "Author Note", note.body, "note", note.id);
  }

  for (const item of detail.entries) {
    const body = item.current_version?.body ?? "";
    if (!body) continue;
    pushChunk(
      "source",
      `${item.entry.source_name}${item.entry.source_date ? ` (${item.entry.source_date})` : ""}`,
      body,
      "entry",
      item.entry.id
    );
  }

  const version_hash = `sha256:${createHash("sha256")
    .update(JSON.stringify(chunks.map((c) => [c.voice, c.text])))
    .digest("hex")
    .slice(0, 24)}`;

  return {
    version_hash,
    estimated_duration_s: Math.round(cursorS * 10) / 10,
    chunks,
  };
}
