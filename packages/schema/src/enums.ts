import { z } from "zod";

export const spaceKindSchema = z.enum(["person", "org"]);
export type SpaceKind = z.infer<typeof spaceKindSchema>;

export const spacePlanSchema = z.enum(["free", "pro", "team", "organization"]);
export type SpacePlan = z.infer<typeof spacePlanSchema>;

export const spaceRoleSchema = z.enum(["owner", "editor", "contributor"]);
export type SpaceRole = z.infer<typeof spaceRoleSchema>;

export const visibilitySchema = z.enum(["draft", "unlisted", "public"]);
export type Visibility = z.infer<typeof visibilitySchema>;

export const commentPolicySchema = z.enum(["off", "on"]);
export type CommentPolicy = z.infer<typeof commentPolicySchema>;

export const hubLayoutSchema = z.enum(["radial", "list", "grid"]);
export type HubLayout = z.infer<typeof hubLayoutSchema>;

export const SUBJECT_COLOR_TOKENS = [
  "subject-red",
  "subject-gold",
  "subject-blue",
  "subject-green",
  "subject-violet",
  "subject-teal",
] as const;

export const subjectColorTokenSchema = z.enum(SUBJECT_COLOR_TOKENS);
export type SubjectColorToken = z.infer<typeof subjectColorTokenSchema>;

export const SUBJECT_COLOR_PALETTE: Record<
  SubjectColorToken,
  { hex: string; glow: string; label: string }
> = {
  "subject-red": { hex: "#E05A5A", glow: "rgba(224, 90, 90, 0.35)", label: "Crimson" },
  "subject-gold": { hex: "#E5B44A", glow: "rgba(229, 180, 74, 0.35)", label: "Gold" },
  "subject-blue": { hex: "#4D9DE0", glow: "rgba(77, 157, 224, 0.35)", label: "Azure" },
  "subject-green": { hex: "#49B675", glow: "rgba(73, 182, 117, 0.35)", label: "Emerald" },
  "subject-violet": { hex: "#9D7CE8", glow: "rgba(157, 124, 232, 0.35)", label: "Violet" },
  "subject-teal": { hex: "#3BB8B8", glow: "rgba(59, 184, 184, 0.35)", label: "Teal" },
};

export const threadLayoutSchema = z.enum(["line", "reader", "sources"]);
export type ThreadLayout = z.infer<typeof threadLayoutSchema>;

export const entryOrderSchema = z.enum(["source_date", "event_date", "manual"]);
export type EntryOrder = z.infer<typeof entryOrderSchema>;

export const threadStatusSchema = z.enum(["draft", "published"]);
export type ThreadStatus = z.infer<typeof threadStatusSchema>;

export const threadSectionKindSchema = z.enum(["phase", "event_group"]);
export type ThreadSectionKind = z.infer<typeof threadSectionKindSchema>;

export const ENTRY_KINDS = [
  "interview",
  "video",
  "record",
  "book",
  "article",
  "image",
  "document",
  "audio",
] as const;

export const entryKindSchema = z.enum(ENTRY_KINDS);
export type EntryKind = z.infer<typeof entryKindSchema>;

export const contentRightsSchema = z.enum([
  "owned",
  "public_record",
  "transcript",
  "third_party_excerpt",
]);
export type ContentRights = z.infer<typeof contentRightsSchema>;

export const mediaKindSchema = z.enum([
  "video",
  "audio",
  "pdf",
  "image",
  "book_photo",
]);
export type MediaKind = z.infer<typeof mediaKindSchema>;

export const noteTargetTypeSchema = z.enum(["thread", "entry", "passage"]);
export type NoteTargetType = z.infer<typeof noteTargetTypeSchema>;

export const refTypeSchema = z.enum(["entry", "passage"]);
export type RefType = z.infer<typeof refTypeSchema>;

export const responseStateSchema = z.enum(["draft", "published", "withdrawn"]);
export type ResponseState = z.infer<typeof responseStateSchema>;

export const replyFlagStateSchema = z.enum(["none", "notified", "answered"]);
export type ReplyFlagState = z.infer<typeof replyFlagStateSchema>;

export const reactionKindSchema = z.enum([
  "strongest_point",
  "needs_source",
  "useful",
]);
export type ReactionKind = z.infer<typeof reactionKindSchema>;

export const followTargetTypeSchema = z.enum(["space", "hub", "thread"]);
export type FollowTargetType = z.infer<typeof followTargetTypeSchema>;

export const reportReasonSchema = z.enum([
  "harassment",
  "misrepresentation",
  "spam",
  "illegal",
  "other",
]);
export type ReportReason = z.infer<typeof reportReasonSchema>;

export const reportStatusSchema = z.enum([
  "open",
  "reviewed",
  "resolved",
  "dismissed",
]);
export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const searchModeSchema = z.enum(["auto", "lexical", "semantic", "question"]);
export type SearchMode = z.infer<typeof searchModeSchema>;

export const searchRefTypeSchema = z.enum([
  "hub",
  "thread",
  "entry",
  "passage",
  "note",
]);
export type SearchRefType = z.infer<typeof searchRefTypeSchema>;

export const audioTargetTypeSchema = z.enum(["hub", "thread", "entry"]);
export type AudioTargetType = z.infer<typeof audioTargetTypeSchema>;

export const FAIR_USE_LIMITS = {
  maxExcerptChars: 1500,
  maxContextChars: 500,
} as const;

export const PLAN_LIMITS: Record<
  SpacePlan,
  {
    maxPublicHubs: number | null;
    maxPrivateDraftHubs: number | null;
    maxEntries: number | null;
    cachedAudioPlayback: "unlimited";
    dailyNewAudioGenerations: number | null;
  }
> = {
  free: {
    maxPublicHubs: 3,
    maxPrivateDraftHubs: 1,
    maxEntries: 200,
    cachedAudioPlayback: "unlimited",
    dailyNewAudioGenerations: 5,
  },
  pro: {
    maxPublicHubs: null,
    maxPrivateDraftHubs: null,
    maxEntries: 5000,
    cachedAudioPlayback: "unlimited",
    dailyNewAudioGenerations: 50,
  },
  team: {
    maxPublicHubs: null,
    maxPrivateDraftHubs: null,
    maxEntries: 25000,
    cachedAudioPlayback: "unlimited",
    dailyNewAudioGenerations: 200,
  },
  organization: {
    maxPublicHubs: null,
    maxPrivateDraftHubs: null,
    maxEntries: null,
    cachedAudioPlayback: "unlimited",
    dailyNewAudioGenerations: null,
  },
};
