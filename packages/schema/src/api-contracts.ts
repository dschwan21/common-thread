import { z } from "zod";
import { isoDateSchema, uuidSchema } from "./ids.js";
import {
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
  reportReasonSchema,
  searchModeSchema,
  searchRefTypeSchema,
  spaceKindSchema,
  spaceRoleSchema,
  subjectColorTokenSchema,
  threadLayoutSchema,
  threadSectionKindSchema,
  visibilitySchema,
} from "./enums.js";
import {
  cropBoxSchema,
  entrySchema,
  entryVersionSchema,
  exportJobSchema,
  generatedAudioSchema,
  hubPositionSchema,
  hubSchema,
  linkSchema,
  mediaSchema,
  noteSchema,
  notificationSchema,
  passageSchema,
  pronunciationOverrideSchema,
  reactionSchema,
  replyFlagSchema,
  reportSchema,
  responseSchema,
  spaceMemberSchema,
  spaceSchema,
  subjectSchema,
  suggestedQuestionSchema,
  threadSchema,
  threadSectionSchema,
  threadSubjectSchema,
  transcriptSegmentSchema,
  userSchema,
} from "./entities.js";

// --- Common Envelopes ---

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export function cursorPageSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    next_cursor: z.string().nullable(),
    total: z.number().int().min(0).optional(),
  });
}

// --- Auth ---

export const magicLinkRequestSchema = z.object({
  email: z.string().email(),
  redirect_to: z.string().optional(),
});
export type MagicLinkRequest = z.infer<typeof magicLinkRequestSchema>;

export const magicLinkCallbackSchema = z.object({
  token: z.string().min(1),
});
export type MagicLinkCallback = z.infer<typeof magicLinkCallbackSchema>;

export const devLoginRequestSchema = z.object({
  email: z.string().email().optional(),
  handle: z.string().min(1).optional(),
});
export type DevLoginRequest = z.infer<typeof devLoginRequestSchema>;

export const authSessionResponseSchema = z.object({
  user: userSchema,
  spaces: z.array(
    z.object({
      space: spaceSchema,
      role: spaceRoleSchema,
    })
  ),
  token: z.string().optional(),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

// --- Spaces ---

export const updateSpaceRequestSchema = z.object({
  name: z.string().min(1).max(140).optional(),
  kind: spaceKindSchema.optional(),
});
export type UpdateSpaceRequest = z.infer<typeof updateSpaceRequestSchema>;

export const addSpaceMemberRequestSchema = z.object({
  user_id: uuidSchema.optional(),
  email: z.string().email().optional(),
  role: spaceRoleSchema,
});
export type AddSpaceMemberRequest = z.infer<typeof addSpaceMemberRequestSchema>;

export const spaceDetailResponseSchema = z.object({
  space: spaceSchema,
  hubs: z.array(hubSchema),
  members: z.array(
    z.object({
      member: spaceMemberSchema,
      user: userSchema,
    })
  ),
});
export type SpaceDetailResponse = z.infer<typeof spaceDetailResponseSchema>;

// --- Hubs & Hub Graph ---

export const createHubRequestSchema = z.object({
  parent_hub_id: uuidSchema.nullable().optional(),
  title: z.string().min(1).max(180),
  summary: z.string().max(2000).optional(),
  visibility: visibilitySchema.optional(),
  layout_default: hubLayoutSchema.optional(),
  comment_policy: commentPolicySchema.optional(),
  suggested_questions: z.array(suggestedQuestionSchema).optional(),
});
export type CreateHubRequest = z.infer<typeof createHubRequestSchema>;

export const updateHubRequestSchema = z.object({
  parent_hub_id: uuidSchema.nullable().optional(),
  title: z.string().min(1).max(180).optional(),
  summary: z.string().max(2000).optional(),
  visibility: visibilitySchema.optional(),
  layout_default: hubLayoutSchema.optional(),
  comment_policy: commentPolicySchema.optional(),
  suggested_questions: z.array(suggestedQuestionSchema).optional(),
});
export type UpdateHubRequest = z.infer<typeof updateHubRequestSchema>;

export const updateHubLayoutRequestSchema = z.object({
  position: hubPositionSchema,
});
export type UpdateHubLayoutRequest = z.infer<typeof updateHubLayoutRequestSchema>;

export const hubGraphNodeThreadSchema = z.object({
  thread: threadSchema,
  subject_ids: z.array(uuidSchema),
  primary_subject_id: uuidSchema.nullable(),
  entry_count: z.number().int().min(0),
  response_count: z.number().int().min(0),
  key_moment_count: z.number().int().min(0),
});
export type HubGraphNodeThread = z.infer<typeof hubGraphNodeThreadSchema>;

export const hubGraphPortalNodeSchema = z.object({
  hub: hubSchema,
  thread_count: z.number().int().min(0),
  subject_count: z.number().int().min(0),
  child_hub_count: z.number().int().min(0),
});
export type HubGraphPortalNode = z.infer<typeof hubGraphPortalNodeSchema>;

export const hubGraphCrossLinkSchema = z.object({
  link: linkSchema,
  from_thread_id: uuidSchema,
  to_thread_id: uuidSchema,
});
export type HubGraphCrossLink = z.infer<typeof hubGraphCrossLinkSchema>;

export const hubGraphResponseSchema = z.object({
  hub: hubSchema,
  space: spaceSchema,
  breadcrumbs: z.array(z.object({ id: uuidSchema, title: z.string() })),
  subjects: z.array(subjectSchema),
  threads: z.array(hubGraphNodeThreadSchema),
  child_hubs: z.array(hubGraphPortalNodeSchema),
  cross_links: z.array(hubGraphCrossLinkSchema),
});
export type HubGraphResponse = z.infer<typeof hubGraphResponseSchema>;

// --- Subjects ---

export const createSubjectRequestSchema = z.object({
  title: z.string().min(1).max(100),
  color_token: subjectColorTokenSchema,
  order: z.number().int().min(0).optional(),
});
export type CreateSubjectRequest = z.infer<typeof createSubjectRequestSchema>;

export const updateSubjectRequestSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  color_token: subjectColorTokenSchema.optional(),
  order: z.number().int().min(0).optional(),
});
export type UpdateSubjectRequest = z.infer<typeof updateSubjectRequestSchema>;

// --- Threads & Sections ---

export const createThreadRequestSchema = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().max(2000).optional(),
  layout_default: threadLayoutSchema.optional(),
  entry_order: entryOrderSchema.optional(),
  visibility: visibilitySchema.optional(),
  subject_ids: z.array(uuidSchema).optional(),
  primary_subject_id: uuidSchema.optional(),
});
export type CreateThreadRequest = z.infer<typeof createThreadRequestSchema>;

export const updateThreadRequestSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  summary: z.string().max(2000).optional(),
  layout_default: threadLayoutSchema.optional(),
  entry_order: entryOrderSchema.optional(),
  visibility: visibilitySchema.optional(),
  subject_ids: z.array(uuidSchema).optional(),
  primary_subject_id: uuidSchema.nullable().optional(),
});
export type UpdateThreadRequest = z.infer<typeof updateThreadRequestSchema>;

export const createThreadSectionRequestSchema = z.object({
  title: z.string().min(1).max(180),
  kind: threadSectionKindSchema,
  position: z.number().int().min(0).optional(),
  event_date: isoDateSchema.nullable().optional(),
});
export type CreateThreadSectionRequest = z.infer<
  typeof createThreadSectionRequestSchema
>;

export const threadDetailResponseSchema = z.object({
  thread: threadSchema,
  hub: hubSchema,
  space: spaceSchema,
  subjects: z.array(
    z.object({
      subject: subjectSchema,
      is_primary: z.boolean(),
    })
  ),
  sections: z.array(threadSectionSchema),
  entries: z.array(
    z.object({
      entry: entrySchema,
      current_version: entryVersionSchema.nullable(),
      media: z.array(mediaSchema),
      passages: z.array(passageSchema),
      notes: z.array(noteSchema),
      links: z.array(linkSchema),
      response_count: z.number().int().min(0),
    })
  ),
  notes: z.array(noteSchema),
});
export type ThreadDetailResponse = z.infer<typeof threadDetailResponseSchema>;

// --- Entries & Versions ---

export const createEntryRequestSchema = z.object({
  section_id: uuidSchema.nullable().optional(),
  kind: entryKindSchema,
  title: z.string().min(1).max(240),
  source_name: z.string().min(1).max(200),
  source_url: z.string().url().nullable().optional(),
  source_date: isoDateSchema.nullable().optional(),
  event_date: isoDateSchema.nullable().optional(),
  position_in_thread: z.number().int().min(0).optional(),
  is_key_moment: z.boolean().optional(),
  content_rights: contentRightsSchema.optional(),
  body: z.string(),
  context_before: z.string().nullable().optional(),
  context_after: z.string().nullable().optional(),
  transcript: z.array(transcriptSegmentSchema).nullable().optional(),
  quote_summary: z.string().max(600).nullable().optional(),
  edit_note: z.string().max(500).nullable().optional(),
});
export type CreateEntryRequest = z.infer<typeof createEntryRequestSchema>;

export const updateEntryRequestSchema = z.object({
  section_id: uuidSchema.nullable().optional(),
  title: z.string().min(1).max(240).optional(),
  source_name: z.string().min(1).max(200).optional(),
  source_url: z.string().url().nullable().optional(),
  source_date: isoDateSchema.nullable().optional(),
  event_date: isoDateSchema.nullable().optional(),
  position_in_thread: z.number().int().min(0).optional(),
  is_key_moment: z.boolean().optional(),
  content_rights: contentRightsSchema.optional(),
  body: z.string().optional(),
  context_before: z.string().nullable().optional(),
  context_after: z.string().nullable().optional(),
  transcript: z.array(transcriptSegmentSchema).nullable().optional(),
  quote_summary: z.string().max(600).nullable().optional(),
  edit_note: z.string().max(500).nullable().optional(),
});
export type UpdateEntryRequest = z.infer<typeof updateEntryRequestSchema>;

export const withdrawEntryRequestSchema = z.object({
  reason: z.string().min(1).max(500),
});
export type WithdrawEntryRequest = z.infer<typeof withdrawEntryRequestSchema>;

// --- Passages ---

export const createPassageRequestSchema = z.object({
  entry_version_id: uuidSchema.optional(),
  start_offset: z.number().int().min(0),
  end_offset: z.number().int().min(0),
  text: z.string().min(1),
  speaker: z.string().max(120).nullable().optional(),
  timecode_start: z.number().min(0).nullable().optional(),
  timecode_end: z.number().min(0).nullable().optional(),
});
export type CreatePassageRequest = z.infer<typeof createPassageRequestSchema>;

// --- Notes ---

export const createNoteRequestSchema = z.object({
  target_type: noteTargetTypeSchema,
  target_id: uuidSchema,
  body: z.string().min(1).max(8000),
  framing_tag: z.string().max(64).nullable().optional(),
});
export type CreateNoteRequest = z.infer<typeof createNoteRequestSchema>;

export const updateNoteRequestSchema = z.object({
  body: z.string().min(1).max(8000),
  framing_tag: z.string().max(64).nullable().optional(),
  edit_note: z.string().max(500).nullable().optional(),
});
export type UpdateNoteRequest = z.infer<typeof updateNoteRequestSchema>;

// --- Links & Compare ---

export const createLinkRequestSchema = z.object({
  from_ref_type: refTypeSchema,
  from_ref_id: uuidSchema,
  to_ref_type: refTypeSchema,
  to_ref_id: uuidSchema,
  label: z.string().min(1).max(160),
});
export type CreateLinkRequest = z.infer<typeof createLinkRequestSchema>;

export const compareSideSchema = z.object({
  ref_type: refTypeSchema,
  ref_id: uuidSchema,
  entry: entrySchema,
  version: entryVersionSchema,
  passage: passageSchema.nullable(),
  text: z.string(),
  date: isoDateSchema.nullable(),
  thread_id: uuidSchema.nullable(),
  thread_title: z.string().nullable(),
});
export type CompareSide = z.infer<typeof compareSideSchema>;

export const compareResponseSchema = z.object({
  older: compareSideSchema,
  newer: compareSideSchema,
  elapsed_label: z.string(),
  diff: z.object({
    ops: z.array(
      z.object({
        type: z.enum(["equal", "removed", "added"]),
        value: z.string(),
      })
    ),
    olderTokens: z.array(
      z.object({
        type: z.enum(["equal", "removed"]),
        value: z.string(),
      })
    ),
    newerTokens: z.array(
      z.object({
        type: z.enum(["equal", "added"]),
        value: z.string(),
      })
    ),
    stats: z.object({
      addedWords: z.number().int().min(0),
      removedWords: z.number().int().min(0),
      unchangedWords: z.number().int().min(0),
      changeRatio: z.number().min(0).max(1),
    }),
  }),
});
export type CompareResponse = z.infer<typeof compareResponseSchema>;

// --- Capture & Inbox ---

export const captureUrlRequestSchema = z.object({
  space_id: uuidSchema,
  url: z.string().url(),
  title: z.string().max(240).optional(),
  excerpt: z.string().optional(),
  context_before: z.string().nullable().optional(),
  context_after: z.string().nullable().optional(),
  content_rights: contentRightsSchema.default("third_party_excerpt"),
  source_name: z.string().max(200).optional(),
  source_date: isoDateSchema.nullable().optional(),
  thread_id: uuidSchema.nullable().optional(),
});
export type CaptureUrlRequest = z.infer<typeof captureUrlRequestSchema>;

export const captureUploadRequestSchema = z.object({
  space_id: uuidSchema,
  kind: entryKindSchema,
  media_kind: mediaKindSchema,
  title: z.string().min(1).max(240),
  source_name: z.string().min(1).max(200),
  source_url: z.string().url().nullable().optional(),
  source_date: isoDateSchema.nullable().optional(),
  content_rights: contentRightsSchema.default("public_record"),
  storage_key: z.string().min(1),
  mime: z.string().min(1),
  checksum: z.string().min(1),
  duration_s: z.number().min(0).nullable().optional(),
  body: z.string().default(""),
  thread_id: uuidSchema.nullable().optional(),
});
export type CaptureUploadRequest = z.infer<typeof captureUploadRequestSchema>;

export const captureBookPhotoRequestSchema = z.object({
  space_id: uuidSchema,
  title: z.string().min(1).max(240),
  source_name: z.string().min(1).max(200),
  source_url: z.string().url(),
  source_date: isoDateSchema.nullable().optional(),
  storage_key: z.string().min(1),
  mime: z.string().default("image/jpeg"),
  checksum: z.string().min(1),
  crop_box: cropBoxSchema,
  extracted_quote: z.string().min(1),
  context_before: z.string().nullable().optional(),
  context_after: z.string().nullable().optional(),
  thread_id: uuidSchema.nullable().optional(),
});
export type CaptureBookPhotoRequest = z.infer<
  typeof captureBookPhotoRequestSchema
>;

export const captureTextRequestSchema = z.object({
  space_id: uuidSchema,
  kind: entryKindSchema.default("document"),
  title: z.string().min(1).max(240),
  source_name: z.string().min(1).max(200),
  source_url: z.string().url().nullable().optional(),
  source_date: isoDateSchema.nullable().optional(),
  event_date: isoDateSchema.nullable().optional(),
  content_rights: contentRightsSchema.default("owned"),
  body: z.string().min(1),
  context_before: z.string().nullable().optional(),
  context_after: z.string().nullable().optional(),
  thread_id: uuidSchema.nullable().optional(),
});
export type CaptureTextRequest = z.infer<typeof captureTextRequestSchema>;

export const fileInboxEntryRequestSchema = z.object({
  thread_id: uuidSchema,
  section_id: uuidSchema.nullable().optional(),
  position_in_thread: z.number().int().min(0).optional(),
  is_key_moment: z.boolean().optional(),
});
export type FileInboxEntryRequest = z.infer<typeof fileInboxEntryRequestSchema>;

// --- Search & Studio ---

export const searchQuerySchema = z.object({
  q: z.string().min(1).max(500),
  scope: z.string().optional(),
  mode: searchModeSchema.default("auto"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const searchHitSchema = z.object({
  ref_type: searchRefTypeSchema,
  ref_id: uuidSchema,
  space_id: uuidSchema,
  hub_id: uuidSchema.nullable(),
  thread_id: uuidSchema.nullable().optional(),
  title: z.string(),
  snippet: z.string(),
  voice: z.enum(["source", "author", "machine"]),
  score: z.number(),
  source_date: isoDateSchema.nullable().optional(),
});
export type SearchHit = z.infer<typeof searchHitSchema>;

export const searchResponseSchema = z.object({
  query: z.string(),
  mode_used: z.enum(["lexical", "semantic", "hybrid", "question"]),
  hits: z.array(searchHitSchema),
  /** Principle 1: pointers only — never invents facts; v2 slot for cited briefings */
  pointers_summary: z.string().optional(),
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;

// --- Audio & Pronunciations ---

export const createAudioRequestSchema = z.object({
  target_type: audioTargetTypeSchema,
  target_id: uuidSchema,
  voice_set: z.string().default("default-3voice"),
});
export type CreateAudioRequest = z.infer<typeof createAudioRequestSchema>;

export const upsertPronunciationsRequestSchema = z.object({
  overrides: z.array(
    z.object({
      term: z.string().min(1).max(120),
      phonetic: z.string().min(1).max(200),
    })
  ),
});
export type UpsertPronunciationsRequest = z.infer<
  typeof upsertPronunciationsRequestSchema
>;

// --- Responses & Reply Flags ---

export const createResponseRequestSchema = z.object({
  space_id: uuidSchema,
  thread_id: uuidSchema.optional(),
  title: z.string().min(1).max(200).optional(),
  body: z.string().min(1).max(8000),
  has_sources: z.boolean().default(false),
  source_url: z.string().url().nullable().optional(),
});
export type CreateResponseRequest = z.infer<typeof createResponseRequestSchema>;

export const upsertReplyFlagRequestSchema = z.object({
  body: z.string().min(1).max(4000),
  reply_thread_id: uuidSchema.nullable().optional(),
  canonical_group_id: uuidSchema.nullable().optional(),
  apply_to_response_ids: z.array(uuidSchema).optional(),
});
export type UpsertReplyFlagRequest = z.infer<
  typeof upsertReplyFlagRequestSchema
>;

export const responderReplyRequestSchema = z.object({
  body: z.string().min(1).max(2000),
});
export type ResponderReplyRequest = z.infer<typeof responderReplyRequestSchema>;

export const responseWithFlagSchema = z.object({
  response: responseSchema,
  author: userSchema,
  space: spaceSchema,
  reply_flag: replyFlagSchema.nullable(),
  reply_flag_author: userSchema.nullable(),
  thread: threadSchema.nullable(),
});
export type ResponseWithFlag = z.infer<typeof responseWithFlagSchema>;

// --- Reactions, Follows, Notifications, Reports, Billing, Export ---

export const followRequestSchema = z.object({
  target_type: followTargetTypeSchema,
  target_id: uuidSchema,
});
export type FollowRequest = z.infer<typeof followRequestSchema>;

export const markNotificationsReadRequestSchema = z.object({
  notification_ids: z.array(uuidSchema).optional(),
  all: z.boolean().optional(),
});
export type MarkNotificationsReadRequest = z.infer<
  typeof markNotificationsReadRequestSchema
>;

export const createReportRequestSchema = z.object({
  target_type: z.string().min(1).max(80),
  target_id: uuidSchema,
  reason: reportReasonSchema,
  details: z.string().max(2000).optional(),
});
export type CreateReportRequest = z.infer<typeof createReportRequestSchema>;

export const createExportRequestSchema = z.object({
  space_id: uuidSchema,
  format: z.enum(["json", "markdown"]).default("json"),
});
export type CreateExportRequest = z.infer<typeof createExportRequestSchema>;

export const billingCheckoutRequestSchema = z.object({
  space_id: uuidSchema,
  plan: z.enum(["pro", "team", "organization"]),
  return_url: z.string().url().optional(),
});
export type BillingCheckoutRequest = z.infer<
  typeof billingCheckoutRequestSchema
>;

// Re-export commonly referenced response entity schemas for convenience
export {
  entrySchema,
  entryVersionSchema,
  exportJobSchema,
  generatedAudioSchema,
  hubSchema,
  linkSchema,
  mediaSchema,
  noteSchema,
  notificationSchema,
  passageSchema,
  pronunciationOverrideSchema,
  reactionSchema,
  replyFlagSchema,
  reportSchema,
  responseSchema,
  spaceMemberSchema,
  spaceSchema,
  subjectSchema,
  threadSchema,
  threadSectionSchema,
  threadSubjectSchema,
  userSchema,
};
