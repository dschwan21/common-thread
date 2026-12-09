import { z } from "zod";
import { isoDateSchema, isoDateTimeSchema, uuidSchema } from "./ids.js";
import {
  FAIR_USE_LIMITS,
  audioTargetTypeSchema,
  commentPolicySchema,
  contentRightsSchema,
  entryKindSchema,
  entryOrderSchema,
  followTargetTypeSchema,
  hubLayoutSchema,
  mediaKindSchema,
  noteTargetTypeSchema,
  reactionKindSchema,
  refTypeSchema,
  replyFlagStateSchema,
  reportReasonSchema,
  reportStatusSchema,
  responseStateSchema,
  searchRefTypeSchema,
  spaceKindSchema,
  spacePlanSchema,
  spaceRoleSchema,
  subjectColorTokenSchema,
  threadLayoutSchema,
  threadSectionKindSchema,
  threadStatusSchema,
  visibilitySchema,
} from "./enums.js";

const timestampsSchema = z.object({
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
  deleted_at: isoDateTimeSchema.nullable().default(null),
});

export const userSchema = z
  .object({
    id: uuidSchema,
    email: z.string().email(),
    handle: z
      .string()
      .min(2)
      .max(48)
      .regex(/^[a-z0-9][a-z0-9_-]*$/),
    display_name: z.string().min(1).max(120),
    avatar_url: z.string().url().nullable().default(null),
    bio: z.string().max(500).nullable().default(null),
  })
  .merge(timestampsSchema);
export type User = z.infer<typeof userSchema>;

export const spaceSchema = z
  .object({
    id: uuidSchema,
    owner_id: uuidSchema,
    handle: z
      .string()
      .min(2)
      .max(48)
      .regex(/^[a-z0-9][a-z0-9_-]*$/),
    name: z.string().min(1).max(140),
    kind: spaceKindSchema,
    plan: spacePlanSchema.default("free"),
  })
  .merge(timestampsSchema);
export type Space = z.infer<typeof spaceSchema>;

export const spaceMemberSchema = z
  .object({
    space_id: uuidSchema,
    user_id: uuidSchema,
    role: spaceRoleSchema,
  })
  .merge(timestampsSchema);
export type SpaceMember = z.infer<typeof spaceMemberSchema>;

export const hubPositionSchema = z.object({
  x: z.number().default(0),
  y: z.number().default(0),
  zoom: z.number().positive().optional(),
  node_positions: z
    .record(z.string(), z.object({ x: z.number(), y: z.number() }))
    .optional(),
});
export type HubPosition = z.infer<typeof hubPositionSchema>;

export const suggestedQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1).max(280),
  target_ref_type: searchRefTypeSchema.optional(),
  target_ref_id: uuidSchema.optional(),
});
export type SuggestedQuestion = z.infer<typeof suggestedQuestionSchema>;

export const hubSchema = z
  .object({
    id: uuidSchema,
    space_id: uuidSchema,
    parent_hub_id: uuidSchema.nullable().default(null),
    title: z.string().min(1).max(180),
    summary: z.string().max(2000).default(""),
    visibility: visibilitySchema.default("draft"),
    layout_default: hubLayoutSchema.default("radial"),
    position: hubPositionSchema.default({ x: 0, y: 0 }),
    comment_policy: commentPolicySchema.default("off"),
    suggested_questions: z.array(suggestedQuestionSchema).default([]),
  })
  .merge(timestampsSchema);
export type Hub = z.infer<typeof hubSchema>;

export const subjectSchema = z
  .object({
    id: uuidSchema,
    hub_id: uuidSchema,
    title: z.string().min(1).max(100),
    color_token: subjectColorTokenSchema,
    order: z.number().int().min(0),
  })
  .merge(timestampsSchema);
export type Subject = z.infer<typeof subjectSchema>;

export const threadSchema = z
  .object({
    id: uuidSchema,
    hub_id: uuidSchema,
    title: z.string().min(1).max(200),
    summary: z.string().max(2000).default(""),
    layout_default: threadLayoutSchema.default("line"),
    entry_order: entryOrderSchema.default("source_date"),
    visibility: visibilitySchema.default("draft"),
    status: threadStatusSchema.default("draft"),
  })
  .merge(timestampsSchema);
export type Thread = z.infer<typeof threadSchema>;

export const threadSubjectSchema = z.object({
  thread_id: uuidSchema,
  subject_id: uuidSchema,
  is_primary: z.boolean().default(false),
  created_at: isoDateTimeSchema,
});
export type ThreadSubject = z.infer<typeof threadSubjectSchema>;

export const threadSectionSchema = z
  .object({
    id: uuidSchema,
    thread_id: uuidSchema,
    title: z.string().min(1).max(180),
    kind: threadSectionKindSchema,
    position: z.number().int().min(0),
    event_date: isoDateSchema.nullable().default(null),
  })
  .merge(timestampsSchema);
export type ThreadSection = z.infer<typeof threadSectionSchema>;

export const entrySchema = z
  .object({
    id: uuidSchema,
    space_id: uuidSchema,
    thread_id: uuidSchema.nullable().default(null),
    section_id: uuidSchema.nullable().default(null),
    kind: entryKindSchema,
    title: z.string().min(1).max(240),
    source_name: z.string().min(1).max(200),
    source_url: z.string().url().nullable().default(null),
    source_date: isoDateSchema.nullable().default(null),
    event_date: isoDateSchema.nullable().default(null),
    added_at: isoDateTimeSchema,
    current_version_id: uuidSchema.nullable().default(null),
    position_in_thread: z.number().int().min(0).default(0),
    is_key_moment: z.boolean().default(false),
    content_rights: contentRightsSchema.default("public_record"),
    withdrawn_at: isoDateTimeSchema.nullable().default(null),
  })
  .merge(timestampsSchema);
export type Entry = z.infer<typeof entrySchema>;

export const transcriptSegmentSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  speaker: z.string().min(1).max(120),
  text: z.string(),
});
export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;

export const entryVersionSchema = z.object({
  id: uuidSchema,
  entry_id: uuidSchema,
  version_no: z.number().int().min(1),
  body: z.string(),
  context_before: z.string().nullable().default(null),
  context_after: z.string().nullable().default(null),
  transcript: z.array(transcriptSegmentSchema).nullable().default(null),
  quote_summary: z.string().max(600).nullable().default(null),
  edited_by: uuidSchema,
  edit_note: z.string().max(500).nullable().default(null),
  created_at: isoDateTimeSchema,
});
export type EntryVersion = z.infer<typeof entryVersionSchema>;

export const cropBoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().positive().max(1),
  height: z.number().positive().max(1),
  page_number: z.number().int().positive().optional(),
});
export type CropBox = z.infer<typeof cropBoxSchema>;

export const mediaSchema = z
  .object({
    id: uuidSchema,
    entry_id: uuidSchema,
    kind: mediaKindSchema,
    storage_key: z.string().min(1),
    duration_s: z.number().min(0).nullable().default(null),
    mime: z.string().min(1),
    checksum: z.string().min(1),
    crop_box: cropBoxSchema.nullable().default(null),
  })
  .merge(timestampsSchema);
export type Media = z.infer<typeof mediaSchema>;

export const passageSchema = z
  .object({
    id: uuidSchema,
    entry_version_id: uuidSchema,
    start_offset: z.number().int().min(0),
    end_offset: z.number().int().min(0),
    text: z.string().min(1),
    speaker: z.string().max(120).nullable().default(null),
    timecode_start: z.number().min(0).nullable().default(null),
    timecode_end: z.number().min(0).nullable().default(null),
  })
  .merge(timestampsSchema);
export type Passage = z.infer<typeof passageSchema>;

export const editHistoryItemSchema = z.object({
  edited_at: isoDateTimeSchema,
  edited_by: uuidSchema,
  previous_body: z.string(),
  edit_note: z.string().nullable().optional(),
});
export type EditHistoryItem = z.infer<typeof editHistoryItemSchema>;

export const noteSchema = z
  .object({
    id: uuidSchema,
    author_id: uuidSchema,
    target_type: noteTargetTypeSchema,
    target_id: uuidSchema,
    body: z.string().min(1).max(8000),
    framing_tag: z.string().max(64).nullable().default(null),
    edit_history: z.array(editHistoryItemSchema).default([]),
  })
  .merge(timestampsSchema);
export type Note = z.infer<typeof noteSchema>;

export const linkSchema = z
  .object({
    id: uuidSchema,
    from_ref_type: refTypeSchema,
    from_ref_id: uuidSchema,
    to_ref_type: refTypeSchema,
    to_ref_id: uuidSchema,
    label: z.string().min(1).max(160),
    created_by: uuidSchema,
  })
  .merge(timestampsSchema);
export type Link = z.infer<typeof linkSchema>;

export const responseSchema = z
  .object({
    id: uuidSchema,
    space_id: uuidSchema,
    thread_id: uuidSchema,
    anchor_passage_id: uuidSchema,
    anchor_version_id: uuidSchema,
    anchor_snapshot_text: z.string().min(1),
    author_id: uuidSchema,
    has_sources: z.boolean().default(false),
    state: responseStateSchema.default("published"),
  })
  .merge(timestampsSchema);
export type ResponseRecord = z.infer<typeof responseSchema>;

export const replyFlagSchema = z
  .object({
    id: uuidSchema,
    response_id: uuidSchema,
    by_author_id: uuidSchema,
    body: z.string().max(4000).nullable().default(null),
    reply_thread_id: uuidSchema.nullable().default(null),
    canonical_group_id: uuidSchema.nullable().default(null),
    responder_reply_body: z.string().max(2000).nullable().default(null),
    state: replyFlagStateSchema.default("notified"),
    notified_at: isoDateTimeSchema.nullable().default(null),
    answered_at: isoDateTimeSchema.nullable().default(null),
    edit_history: z.array(editHistoryItemSchema).default([]),
  })
  .merge(timestampsSchema);
export type ReplyFlag = z.infer<typeof replyFlagSchema>;

export const reactionSchema = z
  .object({
    id: uuidSchema,
    user_id: uuidSchema,
    passage_id: uuidSchema,
    kind: reactionKindSchema,
  })
  .merge(timestampsSchema);
export type Reaction = z.infer<typeof reactionSchema>;

export const followSchema = z.object({
  user_id: uuidSchema,
  target_type: followTargetTypeSchema,
  target_id: uuidSchema,
  created_at: isoDateTimeSchema,
});
export type Follow = z.infer<typeof followSchema>;

export const notificationSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  kind: z.string().min(1).max(80),
  payload: z.record(z.string(), z.unknown()),
  read_at: isoDateTimeSchema.nullable().default(null),
  created_at: isoDateTimeSchema,
});
export type Notification = z.infer<typeof notificationSchema>;

export const audioChunkSchema = z.object({
  index: z.number().int().min(0),
  voice: z.enum(["source", "author", "narrator"]),
  speaker: z.string().optional(),
  text: z.string(),
  start_s: z.number().min(0),
  end_s: z.number().min(0),
  ref_type: z.enum(["thread", "entry", "passage", "note"]).optional(),
  ref_id: uuidSchema.optional(),
});
export type AudioChunk = z.infer<typeof audioChunkSchema>;

export const generatedAudioSchema = z
  .object({
    id: uuidSchema,
    target_type: audioTargetTypeSchema,
    target_id: uuidSchema,
    version_hash: z.string().min(1),
    voice_set: z.string().min(1).default("default-3voice"),
    storage_key: z.string().min(1),
    duration_s: z.number().min(0),
    chunks: z.array(audioChunkSchema).default([]),
  })
  .merge(timestampsSchema);
export type GeneratedAudio = z.infer<typeof generatedAudioSchema>;

export const searchDocumentSchema = z.object({
  id: uuidSchema,
  ref_type: searchRefTypeSchema,
  ref_id: uuidSchema,
  space_id: uuidSchema,
  hub_id: uuidSchema.nullable().default(null),
  visibility: visibilitySchema,
  text: z.string(),
  tsv: z.string().optional(),
  embedding: z.array(z.number()).nullable().default(null),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});
export type SearchDocument = z.infer<typeof searchDocumentSchema>;

export const auditEventSchema = z.object({
  id: uuidSchema,
  actor_id: uuidSchema.nullable().default(null),
  action: z.string().min(1).max(120),
  target_type: z.string().min(1).max(80),
  target_id: uuidSchema,
  diff: z.record(z.string(), z.unknown()).default({}),
  created_at: isoDateTimeSchema,
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

export const usageEventSchema = z.object({
  id: uuidSchema,
  space_id: uuidSchema,
  kind: z.string().min(1).max(80),
  amount: z.number(),
  created_at: isoDateTimeSchema,
});
export type UsageEvent = z.infer<typeof usageEventSchema>;

export const reportSchema = z
  .object({
    id: uuidSchema,
    reporter_id: uuidSchema,
    target_type: z.string().min(1).max(80),
    target_id: uuidSchema,
    reason: reportReasonSchema,
    details: z.string().max(2000).default(""),
    status: reportStatusSchema.default("open"),
  })
  .merge(timestampsSchema);
export type Report = z.infer<typeof reportSchema>;

export const pronunciationOverrideSchema = z
  .object({
    id: uuidSchema,
    space_id: uuidSchema,
    term: z.string().min(1).max(120),
    phonetic: z.string().min(1).max(200),
  })
  .merge(timestampsSchema);
export type PronunciationOverride = z.infer<typeof pronunciationOverrideSchema>;

export const exportJobSchema = z.object({
  id: uuidSchema,
  space_id: uuidSchema,
  requested_by: uuidSchema,
  format: z.enum(["json", "markdown"]).default("json"),
  status: z.enum(["queued", "ready", "failed"]).default("ready"),
  download_url: z.string().nullable().default(null),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});
export type ExportJob = z.infer<typeof exportJobSchema>;

export const databaseSnapshotSchema = z.object({
  users: z.array(userSchema).default([]),
  spaces: z.array(spaceSchema).default([]),
  space_members: z.array(spaceMemberSchema).default([]),
  hubs: z.array(hubSchema).default([]),
  subjects: z.array(subjectSchema).default([]),
  threads: z.array(threadSchema).default([]),
  thread_subjects: z.array(threadSubjectSchema).default([]),
  thread_sections: z.array(threadSectionSchema).default([]),
  entries: z.array(entrySchema).default([]),
  entry_versions: z.array(entryVersionSchema).default([]),
  media: z.array(mediaSchema).default([]),
  passages: z.array(passageSchema).default([]),
  notes: z.array(noteSchema).default([]),
  links: z.array(linkSchema).default([]),
  responses: z.array(responseSchema).default([]),
  reply_flags: z.array(replyFlagSchema).default([]),
  reactions: z.array(reactionSchema).default([]),
  follows: z.array(followSchema).default([]),
  notifications: z.array(notificationSchema).default([]),
  generated_audio: z.array(generatedAudioSchema).default([]),
  search_documents: z.array(searchDocumentSchema).default([]),
  audit_events: z.array(auditEventSchema).default([]),
  usage_events: z.array(usageEventSchema).default([]),
  reports: z.array(reportSchema).default([]),
  pronunciation_overrides: z.array(pronunciationOverrideSchema).default([]),
  export_jobs: z.array(exportJobSchema).default([]),
});
export type DatabaseSnapshot = z.infer<typeof databaseSnapshotSchema>;

export interface FairUseValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * FIX #2: Fair-use excerpting validator.
 * `third_party_excerpt` entries must store bounded quoted text + bounded
 * context windows + canonical source_url (never full pirated article/book bodies).
 * `owned`, `public_record`, and `transcript` entries permit full text.
 */
export function validateContentRightsExcerpt(input: {
  content_rights: z.infer<typeof contentRightsSchema>;
  body: string;
  context_before?: string | null;
  context_after?: string | null;
  source_url?: string | null;
}): FairUseValidationResult {
  if (input.content_rights !== "third_party_excerpt") {
    return { valid: true, errors: [] };
  }

  const errors: string[] = [];
  if (input.body.length > FAIR_USE_LIMITS.maxExcerptChars) {
    errors.push(
      `third_party_excerpt body exceeds fair-use limit of ${FAIR_USE_LIMITS.maxExcerptChars} characters (got ${input.body.length}).`
    );
  }
  if (
    input.context_before &&
    input.context_before.length > FAIR_USE_LIMITS.maxContextChars
  ) {
    errors.push(
      `context_before exceeds fair-use limit of ${FAIR_USE_LIMITS.maxContextChars} characters.`
    );
  }
  if (
    input.context_after &&
    input.context_after.length > FAIR_USE_LIMITS.maxContextChars
  ) {
    errors.push(
      `context_after exceeds fair-use limit of ${FAIR_USE_LIMITS.maxContextChars} characters.`
    );
  }
  if (!input.source_url) {
    errors.push(
      "third_party_excerpt entries require a canonical source_url."
    );
  }

  return { valid: errors.length === 0, errors };
}
