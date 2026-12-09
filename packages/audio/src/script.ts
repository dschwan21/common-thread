import { createHash } from "node:crypto";
import type {
  CompareResponse,
  Entry,
  EntryVersion,
  Note,
  Passage,
  PronunciationOverride,
  ResponseWithFlag,
  ThreadDetailResponse,
} from "@common-thread/schema";
import {
  applyPronunciationOverrides,
  formatEntryKindSpoken,
  formatSpokenDate,
} from "./pronunciation.js";
import type {
  AudioScriptChunk,
  AudioScriptOptions,
  BuiltAudioScript,
  ToneCue,
  VoiceProfile,
} from "./types.js";

const DEFAULT_VOICE_SET = "default-3voice";

function sha256Short(input: string, len: number = 24): string {
  return createHash("sha256").update(input).digest("hex").slice(0, len);
}

function estimateSpeechSeconds(text: string, toneCue: ToneCue): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const base = Math.max(0.9, Math.round((words / 2.6) * 10) / 10);
  const cueExtra =
    toneCue === "quote_start_end"
      ? 0.4
      : toneCue === "compare_marker" || toneCue === "reply_flag_intro"
        ? 0.2
        : 0;
  return Math.round((base + cueExtra) * 10) / 10;
}

class ScriptBuilder {
  private readonly chunks: AudioScriptChunk[] = [];
  private readonly entryChunkKeys: Record<string, string[]> = {};
  private readonly voiceSet: string;
  private readonly overrides: PronunciationOverride[];
  private cursorS = 0;

  constructor(
    voiceSet: string,
    overrides: PronunciationOverride[]
  ) {
    this.voiceSet = voiceSet;
    this.overrides = overrides;
  }

  push(input: {
    voice: AudioScriptChunk["voice"];
    voiceProfile: VoiceProfile;
    toneCue?: ToneCue;
    speaker?: string;
    displayText: string;
    spokenText?: string;
    refType?: AudioScriptChunk["ref_type"];
    refId?: string;
    entryId?: string;
    entryVersionId?: string;
  }): void {
    const trimmedDisplay = input.displayText.trim();
    if (!trimmedDisplay) return;

    const rawSpoken = (input.spokenText ?? trimmedDisplay).trim();
    const spokenText = applyPronunciationOverrides(rawSpoken, this.overrides);
    const displayText = applyPronunciationOverrides(trimmedDisplay, this.overrides);
    const toneCue = input.toneCue ?? "none";

    const dur = estimateSpeechSeconds(spokenText, toneCue);
    const contentHash = sha256Short(
      JSON.stringify([
        input.voiceProfile,
        toneCue,
        input.entryVersionId ?? "",
        spokenText,
      ]),
      20
    );
    const chunkKey = `${this.voiceSet}:${contentHash}`;

    const chunk: AudioScriptChunk = {
      index: this.chunks.length,
      voice: input.voice,
      voiceProfile: input.voiceProfile,
      toneCue,
      speaker: input.speaker,
      text: displayText,
      spokenText,
      start_s: Math.round(this.cursorS * 10) / 10,
      end_s: Math.round((this.cursorS + dur) * 10) / 10,
      ref_type: input.refType,
      ref_id: input.refId,
      contentHash,
      chunkKey,
      entryId: input.entryId,
      entryVersionId: input.entryVersionId,
    };

    this.chunks.push(chunk);
    this.cursorS += dur;

    if (input.entryId) {
      const list = this.entryChunkKeys[input.entryId] ?? [];
      list.push(chunkKey);
      this.entryChunkKeys[input.entryId] = list;
    }
  }

  pushHeading(
    text: string,
    ref?: {
      refType?: AudioScriptChunk["ref_type"];
      refId?: string;
      entryId?: string;
      entryVersionId?: string;
    }
  ): void {
    this.push({
      voice: "author",
      voiceProfile: "voice_b_heading",
      toneCue: "none",
      speaker: "Heading",
      displayText: text,
      spokenText: text,
      ...ref,
    });
  }

  pushSourceQuote(input: {
    speaker: string;
    text: string;
    refType: "entry" | "passage";
    refId: string;
    entryId?: string;
    entryVersionId?: string;
  }): void {
    const clean = input.text.trim();
    if (!clean) return;
    this.push({
      voice: "source",
      voiceProfile: "voice_a_source",
      toneCue: "quote_start_end",
      speaker: input.speaker,
      displayText: clean,
      spokenText: `Quote. ${clean} End quote.`,
      refType: input.refType,
      refId: input.refId,
      entryId: input.entryId,
      entryVersionId: input.entryVersionId,
    });
  }

  pushAuthorNotes(
    notes: Note[],
    authorNamesById: Record<string, string>,
    defaultAuthorName: string,
    entryId?: string
  ): void {
    let lastIntroducedAuthor: string | null = null;
    for (const note of notes) {
      if (note.deleted_at !== null) continue;
      const authorName = authorNamesById[note.author_id] ?? defaultAuthorName;
      const needsIntro = lastIntroducedAuthor !== authorName;
      const spoken = needsIntro
        ? `Note from ${authorName}. ${note.body.trim()}`
        : note.body.trim();
      lastIntroducedAuthor = authorName;

      this.push({
        voice: "author",
        voiceProfile: "voice_b_author",
        toneCue: "none",
        speaker: `Note from ${authorName}`,
        displayText: note.body.trim(),
        spokenText: spoken,
        refType: "note",
        refId: note.id,
        entryId,
      });
    }
  }

  pushReplyFlag(input: {
    authorName: string;
    body: string;
    refId?: string;
  }): void {
    const clean = input.body.trim();
    if (!clean) return;
    this.push({
      voice: "narrator",
      voiceProfile: "voice_c_reply_flag",
      toneCue: "reply_flag_intro",
      speaker: `Author's reply (${input.authorName})`,
      displayText: clean,
      spokenText: `Author's reply. ${clean}`,
      refType: input.refId ? "thread" : undefined,
      refId: input.refId,
    });
  }

  build(): BuiltAudioScript {
    const versionHash = `sha256:${sha256Short(
      JSON.stringify([
        this.voiceSet,
        this.chunks.map((c) => c.contentHash),
      ]),
      24
    )}`;

    return {
      version_hash: versionHash,
      voice_set: this.voiceSet,
      estimated_duration_s: Math.round(this.cursorS * 10) / 10,
      chunks: this.chunks,
      entryChunkKeys: this.entryChunkKeys,
    };
  }
}

function buildEntryHeadingText(entry: Entry): string {
  const spokenDate = formatSpokenDate(entry.source_date);
  const kindLabel = formatEntryKindSpoken(entry.kind);
  const dateAndKind = spokenDate ? `${spokenDate}. ${kindLabel}.` : `${kindLabel}.`;
  return `${dateAndKind} ${entry.source_name}.`;
}

/**
 * Mode 1: Read a full Thread (headings & dates in Voice B short, author notes in Voice B
 * introduced once as "Note from <name>", source quotes in Voice A with tone cues & Quote/End quote).
 * One chunk per passage or note for granular chunk caching (Acceptance Test E2).
 */
export function buildThreadAudioScript(
  detail: ThreadDetailResponse,
  overrides: PronunciationOverride[] = [],
  options: AudioScriptOptions = {}
): BuiltAudioScript {
  const voiceSet = options.voiceSet ?? DEFAULT_VOICE_SET;
  const authorNames = options.authorNamesById ?? {};
  const defaultAuthor = options.defaultAuthorName ?? detail.space.name;
  const builder = new ScriptBuilder(voiceSet, overrides);

  builder.pushHeading(
    `${detail.thread.title}.${detail.thread.summary ? ` ${detail.thread.summary}` : ""}`,
    { refType: "thread", refId: detail.thread.id }
  );

  // Thread-level author notes (introduced once as "Note from <name>")
  builder.pushAuthorNotes(detail.notes, authorNames, defaultAuthor);

  for (const item of detail.entries) {
    if (item.entry.withdrawn_at !== null) continue;
    const version = item.current_version;
    if (!version) continue;

    // Heading & date in Voice B short
    builder.pushHeading(buildEntryHeadingText(item.entry), {
      refType: "entry",
      refId: item.entry.id,
      entryId: item.entry.id,
      entryVersionId: version.id,
    });

    // Source passages (one chunk per passage) OR full entry body if no passages extracted
    const activePassages = item.passages.filter((p) => p.deleted_at === null);
    if (activePassages.length > 0) {
      for (const passage of activePassages) {
        builder.pushSourceQuote({
          speaker:
            passage.speaker ??
            `${item.entry.source_name}${item.entry.source_date ? ` (${item.entry.source_date})` : ""}`,
          text: passage.text,
          refType: "passage",
          refId: passage.id,
          entryId: item.entry.id,
          entryVersionId: version.id,
        });
      }
    } else if (version.body.trim()) {
      builder.pushSourceQuote({
        speaker: `${item.entry.source_name}${item.entry.source_date ? ` (${item.entry.source_date})` : ""}`,
        text: version.body,
        refType: "entry",
        refId: item.entry.id,
        entryId: item.entry.id,
        entryVersionId: version.id,
      });
    }

    // Entry-level author notes
    builder.pushAuthorNotes(
      item.notes,
      authorNames,
      defaultAuthor,
      item.entry.id
    );
  }

  return builder.build();
}

export interface SingleEntryAudioInput {
  entry: Entry;
  current_version: EntryVersion | null;
  passages: Passage[];
  notes: Note[];
  authorName?: string;
}

/**
 * Mode 2: Read a single Entry.
 */
export function buildEntryAudioScript(
  input: SingleEntryAudioInput,
  overrides: PronunciationOverride[] = [],
  options: AudioScriptOptions = {}
): BuiltAudioScript {
  const voiceSet = options.voiceSet ?? DEFAULT_VOICE_SET;
  const authorNames = options.authorNamesById ?? {};
  const defaultAuthor = options.defaultAuthorName ?? input.authorName ?? "Author";
  const builder = new ScriptBuilder(voiceSet, overrides);

  const version = input.current_version;
  builder.pushHeading(
    `${buildEntryHeadingText(input.entry)} ${input.entry.title}.`,
    {
      refType: "entry",
      refId: input.entry.id,
      entryId: input.entry.id,
      entryVersionId: version?.id,
    }
  );

  if (version) {
    const activePassages = input.passages.filter((p) => p.deleted_at === null);
    if (activePassages.length > 0) {
      for (const p of activePassages) {
        builder.pushSourceQuote({
          speaker: p.speaker ?? input.entry.source_name,
          text: p.text,
          refType: "passage",
          refId: p.id,
          entryId: input.entry.id,
          entryVersionId: version.id,
        });
      }
    } else if (version.body.trim()) {
      builder.pushSourceQuote({
        speaker: input.entry.source_name,
        text: version.body,
        refType: "entry",
        refId: input.entry.id,
        entryId: input.entry.id,
        entryVersionId: version.id,
      });
    }
  }

  builder.pushAuthorNotes(input.notes, authorNames, defaultAuthor, input.entry.id);
  return builder.build();
}

/**
 * Mode 3: Read a Compare view (older -> spoken marker -> newer).
 */
export function buildCompareAudioScript(
  compare: CompareResponse,
  overrides: PronunciationOverride[] = [],
  options: AudioScriptOptions = {}
): BuiltAudioScript {
  const voiceSet = options.voiceSet ?? DEFAULT_VOICE_SET;
  const builder = new ScriptBuilder(voiceSet, overrides);

  // Older side heading + Voice A quote
  builder.pushHeading(
    `Earlier record. ${buildEntryHeadingText(compare.older.entry)}`,
    {
      refType: compare.older.ref_type,
      refId: compare.older.ref_id,
      entryId: compare.older.entry.id,
      entryVersionId: compare.older.version.id,
    }
  );
  builder.pushSourceQuote({
    speaker:
      compare.older.passage?.speaker ?? compare.older.entry.source_name,
    text: compare.older.text,
    refType: compare.older.ref_type,
    refId: compare.older.ref_id,
    entryId: compare.older.entry.id,
    entryVersionId: compare.older.version.id,
  });

  // Spoken compare marker
  const markerText = compare.elapsed_label
    ? `Compared with later record, ${compare.elapsed_label} later.`
    : "Compared with later record.";
  builder.push({
    voice: "narrator",
    voiceProfile: "voice_b_heading",
    toneCue: "compare_marker",
    speaker: "Compare marker",
    displayText: markerText,
    spokenText: markerText,
  });

  // Newer side heading + Voice A quote
  builder.pushHeading(
    `Later record. ${buildEntryHeadingText(compare.newer.entry)}`,
    {
      refType: compare.newer.ref_type,
      refId: compare.newer.ref_id,
      entryId: compare.newer.entry.id,
      entryVersionId: compare.newer.version.id,
    }
  );
  builder.pushSourceQuote({
    speaker:
      compare.newer.passage?.speaker ?? compare.newer.entry.source_name,
    text: compare.newer.text,
    refType: compare.newer.ref_type,
    refId: compare.newer.ref_id,
    entryId: compare.newer.entry.id,
    entryVersionId: compare.newer.version.id,
  });

  return builder.build();
}

export interface ResponseAudioInput {
  responseWithFlag: ResponseWithFlag;
  responseBody: string;
}

/**
 * Mode 4: Read a Response (anchor quote -> response -> Author's reply flag in Voice C).
 */
export function buildResponseAudioScript(
  input: ResponseAudioInput,
  overrides: PronunciationOverride[] = [],
  options: AudioScriptOptions = {}
): BuiltAudioScript {
  const voiceSet = options.voiceSet ?? DEFAULT_VOICE_SET;
  const builder = new ScriptBuilder(voiceSet, overrides);
  const { response, author, reply_flag, reply_flag_author, thread } =
    input.responseWithFlag;

  // 1. Anchor quote in Voice A
  builder.pushHeading("Anchored passage.", {
    refType: "passage",
    refId: response.anchor_passage_id,
  });
  builder.pushSourceQuote({
    speaker: "Anchored source passage",
    text: response.anchor_snapshot_text,
    refType: "passage",
    refId: response.anchor_passage_id,
    entryVersionId: response.anchor_version_id,
  });

  // 2. Response body in Voice B
  builder.push({
    voice: "author",
    voiceProfile: "voice_b_author",
    toneCue: "none",
    speaker: `Response from ${author.display_name}`,
    displayText: input.responseBody.trim(),
    spokenText: `Note from ${author.display_name}. ${input.responseBody.trim()}`,
    refType: thread ? "thread" : undefined,
    refId: thread?.id,
  });

  // 3. Guaranteed Author's Reply Flag in Voice C
  if (reply_flag && reply_flag.state === "answered" && reply_flag.body) {
    builder.pushReplyFlag({
      authorName: reply_flag_author?.display_name ?? "Original author",
      body: reply_flag.body,
      refId: reply_flag.reply_thread_id ?? undefined,
    });

    if (reply_flag.responder_reply_body) {
      builder.push({
        voice: "author",
        voiceProfile: "voice_b_author",
        toneCue: "none",
        speaker: `Follow-up from ${author.display_name}`,
        displayText: reply_flag.responder_reply_body,
        spokenText: `Follow-up from ${author.display_name}. ${reply_flag.responder_reply_body}`,
      });
    }
  } else if (reply_flag && reply_flag.state === "notified") {
    const notifiedDate = reply_flag.notified_at
      ? formatSpokenDate(reply_flag.notified_at)
      : "";
    builder.push({
      voice: "narrator",
      voiceProfile: "voice_c_reply_flag",
      toneCue: "none",
      speaker: "Reply flag status",
      displayText: notifiedDate
        ? `Author notified on ${notifiedDate}.`
        : "Author notified.",
      spokenText: notifiedDate
        ? `Author's reply pending. Author notified on ${notifiedDate}.`
        : "Author's reply pending.",
    });
  }

  return builder.build();
}

export interface QuestionResultAudioItem {
  refType: "passage" | "entry" | "note";
  refId: string;
  entryId?: string | null;
  entryVersionId?: string | null;
  title: string;
  sourceName?: string | null;
  sourceDate?: string | null;
  voice: "source" | "author";
  text: string;
}

/**
 * Mode 5: Read a Question search result list (oldest first, separating Source Voice A
 * from Author Commentary Voice B).
 */
export function buildQuestionResultsAudioScript(
  input: {
    query: string;
    items: QuestionResultAudioItem[];
  },
  overrides: PronunciationOverride[] = [],
  options: AudioScriptOptions = {}
): BuiltAudioScript {
  const voiceSet = options.voiceSet ?? DEFAULT_VOICE_SET;
  const builder = new ScriptBuilder(voiceSet, overrides);

  builder.pushHeading(
    `Question: ${input.query}. ${input.items.length} grounded record ${input.items.length === 1 ? "pointer" : "pointers"}, oldest first.`
  );

  let lastNoteAuthor: string | null = null;

  for (const item of input.items) {
    const dateSpoken = formatSpokenDate(item.sourceDate);
    if (item.voice === "author" || item.refType === "note") {
      const authorName = item.sourceName ?? "Author";
      const intro =
        lastNoteAuthor !== authorName ? `Note from ${authorName}. ` : "";
      lastNoteAuthor = authorName;
      builder.push({
        voice: "author",
        voiceProfile: "voice_b_author",
        toneCue: "none",
        speaker: `Note from ${authorName}`,
        displayText: item.text,
        spokenText: `${intro}${item.text}`,
        refType: "note",
        refId: item.refId,
      });
    } else {
      lastNoteAuthor = null;
      const heading = dateSpoken
        ? `${dateSpoken}. ${item.sourceName ?? item.title}.`
        : `${item.sourceName ?? item.title}.`;
      builder.pushHeading(heading, {
        refType: item.refType,
        refId: item.refId,
        entryId: item.entryId ?? undefined,
        entryVersionId: item.entryVersionId ?? undefined,
      });
      builder.pushSourceQuote({
        speaker: item.sourceName ?? item.title,
        text: item.text,
        refType: item.refType,
        refId: item.refId,
        entryId: item.entryId ?? undefined,
        entryVersionId: item.entryVersionId ?? undefined,
      });
    }
  }

  return builder.build();
}
