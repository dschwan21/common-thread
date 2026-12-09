import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { generateUuidV7 } from "./ids.js";
import {
  PLAN_LIMITS,
  type AudioTargetType,
  type ContentRights,
  type EntryKind,
  type FollowTargetType,
  type MediaKind,
  type NoteTargetType,
  type ReactionKind,
  type RefType,
  type ReportReason,
  type SpaceRole,
  type SubjectColorToken,
  type ThreadLayout,
  type ThreadSectionKind,
  type Visibility,
} from "./enums.js";
import {
  databaseSnapshotSchema,
  validateContentRightsExcerpt,
  type AuditEvent,
  type CropBox,
  type DatabaseSnapshot,
  type Entry,
  type EntryVersion,
  type ExportJob,
  type Follow,
  type GeneratedAudio,
  type Hub,
  type HubPosition,
  type Link,
  type Media,
  type Note,
  type Notification,
  type Passage,
  type PronunciationOverride,
  type Reaction,
  type ReplyFlag,
  type Report,
  type ResponseRecord,
  type SearchDocument,
  type Space,
  type SpaceMember,
  type Subject,
  type SuggestedQuestion,
  type Thread,
  type ThreadSection,
  type ThreadSubject,
  type TranscriptSegment,
  type UsageEvent,
  type User,
} from "./entities.js";
import type {
  HubGraphResponse,
  ResponseWithFlag,
  ThreadDetailResponse,
} from "./api-contracts.js";

export interface ActorContext {
  userId: string | null;
}

export class RepositoryError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(
    code: string,
    message: string,
    statusCode: number = 400,
    details?: unknown
  ) {
    super(message);
    this.name = "RepositoryError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export interface CommonThreadRepository {
  // Snapshot / lifecycle
  getSnapshot(): DatabaseSnapshot;
  flush?(): void;

  // Users & Spaces
  getUserById(id: string): User | null;
  getUserByEmail(email: string): User | null;
  getUserByHandle(handle: string): User | null;
  listUserSpaces(userId: string): Array<{ space: Space; role: SpaceRole }>;
  getSpaceByHandle(handle: string, actor: ActorContext): {
    space: Space;
    hubs: Hub[];
    members: Array<{ member: SpaceMember; user: User }>;
  } | null;
  getSpaceById(id: string): Space | null;
  isSpaceMember(spaceId: string, userId: string | null): boolean;
  getSpaceRole(spaceId: string, userId: string | null): SpaceRole | null;
  updateSpace(
    spaceId: string,
    patch: { name?: string; kind?: "person" | "org" },
    actor: ActorContext
  ): Space;
  listSpaceMembers(
    spaceId: string,
    actor: ActorContext
  ): Array<{ member: SpaceMember; user: User }>;
  addSpaceMember(
    spaceId: string,
    input: { user_id?: string; email?: string; role: SpaceRole },
    actor: ActorContext
  ): SpaceMember;
  removeSpaceMember(
    spaceId: string,
    targetUserId: string,
    actor: ActorContext
  ): void;

  // Hubs & Subjects
  getHub(hubId: string, actor: ActorContext): Hub | null;
  getHubGraph(hubId: string, actor: ActorContext): HubGraphResponse | null;
  createHub(
    spaceId: string,
    input: {
      parent_hub_id?: string | null;
      title: string;
      summary?: string;
      visibility?: Visibility;
      layout_default?: "radial" | "list" | "grid";
      comment_policy?: "off" | "on";
      suggested_questions?: SuggestedQuestion[];
    },
    actor: ActorContext
  ): Hub;
  updateHub(
    hubId: string,
    patch: {
      parent_hub_id?: string | null;
      title?: string;
      summary?: string;
      visibility?: Visibility;
      layout_default?: "radial" | "list" | "grid";
      comment_policy?: "off" | "on";
      suggested_questions?: SuggestedQuestion[];
    },
    actor: ActorContext
  ): Hub;
  updateHubLayout(
    hubId: string,
    position: HubPosition,
    actor: ActorContext
  ): Hub;
  createSubject(
    hubId: string,
    input: { title: string; color_token: SubjectColorToken; order?: number },
    actor: ActorContext
  ): Subject;
  updateSubject(
    subjectId: string,
    patch: { title?: string; color_token?: SubjectColorToken; order?: number },
    actor: ActorContext
  ): Subject;

  // Threads & Sections
  getThreadDetail(
    threadId: string,
    actor: ActorContext
  ): ThreadDetailResponse | null;
  createThread(
    hubId: string,
    input: {
      title: string;
      summary?: string;
      layout_default?: ThreadLayout;
      entry_order?: "source_date" | "event_date" | "manual";
      visibility?: Visibility;
      subject_ids?: string[];
      primary_subject_id?: string;
    },
    actor: ActorContext
  ): Thread;
  updateThread(
    threadId: string,
    patch: {
      title?: string;
      summary?: string;
      layout_default?: ThreadLayout;
      entry_order?: "source_date" | "event_date" | "manual";
      visibility?: Visibility;
      subject_ids?: string[];
      primary_subject_id?: string | null;
    },
    actor: ActorContext
  ): Thread;
  publishThread(threadId: string, actor: ActorContext): Thread;
  unpublishThread(threadId: string, actor: ActorContext): Thread;
  createThreadSection(
    threadId: string,
    input: {
      title: string;
      kind: ThreadSectionKind;
      position?: number;
      event_date?: string | null;
    },
    actor: ActorContext
  ): ThreadSection;

  // Entries, Versions & Media
  getEntry(
    entryId: string,
    actor: ActorContext
  ): {
    entry: Entry;
    current_version: EntryVersion | null;
    media: Media[];
    passages: Passage[];
    notes: Note[];
  } | null;
  listEntryVersions(entryId: string, actor: ActorContext): EntryVersion[];
  createEntry(
    input: {
      space_id: string;
      thread_id: string | null;
      section_id?: string | null;
      kind: EntryKind;
      title: string;
      source_name: string;
      source_url?: string | null;
      source_date?: string | null;
      event_date?: string | null;
      position_in_thread?: number;
      is_key_moment?: boolean;
      content_rights?: ContentRights;
      body: string;
      context_before?: string | null;
      context_after?: string | null;
      transcript?: TranscriptSegment[] | null;
      quote_summary?: string | null;
      edit_note?: string | null;
      media?: {
        kind: MediaKind;
        storage_key: string;
        duration_s?: number | null;
        mime: string;
        checksum: string;
        crop_box?: CropBox | null;
      };
    },
    actor: ActorContext
  ): { entry: Entry; version: EntryVersion; media: Media | null };
  updateEntry(
    entryId: string,
    patch: {
      section_id?: string | null;
      title?: string;
      source_name?: string;
      source_url?: string | null;
      source_date?: string | null;
      event_date?: string | null;
      position_in_thread?: number;
      is_key_moment?: boolean;
      content_rights?: ContentRights;
      body?: string;
      context_before?: string | null;
      context_after?: string | null;
      transcript?: TranscriptSegment[] | null;
      quote_summary?: string | null;
      edit_note?: string | null;
    },
    actor: ActorContext
  ): { entry: Entry; version: EntryVersion | null };
  withdrawEntry(
    entryId: string,
    reason: string,
    actor: ActorContext
  ): Entry;
  listInbox(spaceId: string, actor: ActorContext): Array<{
    entry: Entry;
    current_version: EntryVersion | null;
    media: Media[];
  }>;
  fileInboxEntry(
    entryId: string,
    input: {
      thread_id: string;
      section_id?: string | null;
      position_in_thread?: number;
      is_key_moment?: boolean;
    },
    actor: ActorContext
  ): Entry;

  // Passages, Notes, Links
  createPassage(
    entryId: string,
    input: {
      entry_version_id?: string;
      start_offset: number;
      end_offset: number;
      text: string;
      speaker?: string | null;
      timecode_start?: number | null;
      timecode_end?: number | null;
    },
    actor: ActorContext
  ): Passage;
  getPassage(passageId: string, actor: ActorContext): Passage | null;
  createNote(
    input: {
      target_type: NoteTargetType;
      target_id: string;
      body: string;
      framing_tag?: string | null;
    },
    actor: ActorContext
  ): Note;
  updateNote(
    noteId: string,
    patch: { body: string; framing_tag?: string | null; edit_note?: string | null },
    actor: ActorContext
  ): Note;
  deleteNote(noteId: string, actor: ActorContext): void;
  createLink(
    input: {
      from_ref_type: RefType;
      from_ref_id: string;
      to_ref_type: RefType;
      to_ref_id: string;
      label: string;
    },
    actor: ActorContext
  ): Link;
  deleteLink(linkId: string, actor: ActorContext): void;
  listLinksForThread(threadId: string, actor: ActorContext): Link[];

  // Responses & Reply Flags
  createResponse(
    passageId: string,
    input: {
      space_id: string;
      thread_id?: string;
      title?: string;
      body: string;
      has_sources?: boolean;
      source_url?: string | null;
    },
    actor: ActorContext
  ): ResponseWithFlag;
  listPassageResponses(
    passageId: string,
    actor: ActorContext
  ): ResponseWithFlag[];
  getResponse(
    responseId: string,
    actor: ActorContext
  ): ResponseWithFlag | null;
  upsertReplyFlag(
    responseId: string,
    input: {
      body: string;
      reply_thread_id?: string | null;
      canonical_group_id?: string | null;
      apply_to_response_ids?: string[];
    },
    actor: ActorContext
  ): ReplyFlag;
  getReplyFlag(responseId: string, actor: ActorContext): ReplyFlag | null;
  addResponderReply(
    responseId: string,
    body: string,
    actor: ActorContext
  ): ReplyFlag;

  // Reactions, Follows, Notifications, Reports, Audio, Pronunciations, Export
  putReaction(
    passageId: string,
    kind: ReactionKind,
    actor: ActorContext
  ): Reaction;
  deleteReaction(
    passageId: string,
    kind: ReactionKind,
    actor: ActorContext
  ): void;
  listPassageReactions(passageId: string): Reaction[];
  putFollow(
    targetType: FollowTargetType,
    targetId: string,
    actor: ActorContext
  ): Follow;
  deleteFollow(
    targetType: FollowTargetType,
    targetId: string,
    actor: ActorContext
  ): void;
  listNotifications(actor: ActorContext): Notification[];
  markNotificationsRead(
    input: { notification_ids?: string[]; all?: boolean },
    actor: ActorContext
  ): number;
  createReport(
    input: {
      target_type: string;
      target_id: string;
      reason: ReportReason;
      details?: string;
    },
    actor: ActorContext
  ): Report;
  getPronunciations(spaceId: string): PronunciationOverride[];
  upsertPronunciations(
    spaceId: string,
    overrides: Array<{ term: string; phonetic: string }>,
    actor: ActorContext
  ): PronunciationOverride[];
  getGeneratedAudio(id: string): GeneratedAudio | null;
  findCachedAudio(
    targetType: AudioTargetType,
    targetId: string,
    versionHash: string,
    voiceSet: string
  ): GeneratedAudio | null;
  saveGeneratedAudio(
    audio: GeneratedAudio,
    spaceId: string,
    isNewGeneration: boolean
  ): GeneratedAudio;
  createExportJob(
    spaceId: string,
    format: "json" | "markdown",
    actor: ActorContext
  ): ExportJob;
  getExportJob(id: string, actor: ActorContext): ExportJob | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

export class InMemoryRepository implements CommonThreadRepository {
  protected data: DatabaseSnapshot;

  constructor(initialSnapshot?: Partial<DatabaseSnapshot>) {
    this.data = databaseSnapshotSchema.parse(initialSnapshot ?? {});
  }

  getSnapshot(): DatabaseSnapshot {
    return structuredClone(this.data);
  }

  flush(): void {
    // No-op in memory; overridden by FileBackedRepository
  }

  protected persist(): void {
    // No-op in memory; overridden by FileBackedRepository
  }

  protected requireUser(actor: ActorContext): string {
    if (!actor.userId) {
      throw new RepositoryError("UNAUTHORIZED", "Authentication required.", 401);
    }
    return actor.userId;
  }

  isSpaceMember(spaceId: string, userId: string | null): boolean {
    if (!userId) return false;
    const space = this.data.spaces.find(
      (s) => s.id === spaceId && s.deleted_at === null
    );
    if (!space) return false;
    if (space.owner_id === userId) return true;
    return this.data.space_members.some(
      (m) =>
        m.space_id === spaceId &&
        m.user_id === userId &&
        m.deleted_at === null
    );
  }

  getSpaceRole(spaceId: string, userId: string | null): SpaceRole | null {
    if (!userId) return null;
    const space = this.data.spaces.find(
      (s) => s.id === spaceId && s.deleted_at === null
    );
    if (!space) return null;
    if (space.owner_id === userId) return "owner";
    const member = this.data.space_members.find(
      (m) =>
        m.space_id === spaceId &&
        m.user_id === userId &&
        m.deleted_at === null
    );
    return member?.role ?? null;
  }

  protected requireSpaceMembership(
    spaceId: string,
    actor: ActorContext,
    allowedRoles: SpaceRole[] = ["owner", "editor", "contributor"]
  ): string {
    const userId = this.requireUser(actor);
    const role = this.getSpaceRole(spaceId, userId);
    if (!role || !allowedRoles.includes(role)) {
      throw new RepositoryError(
        "FORBIDDEN",
        "You do not have permission to perform this action in this space.",
        403
      );
    }
    return userId;
  }

  protected canReadVisibility(
    spaceId: string,
    visibility: Visibility,
    actor: ActorContext,
    isDirectLookup: boolean = true
  ): boolean {
    if (visibility === "public") return true;
    if (visibility === "unlisted" && isDirectLookup) return true;
    return this.isSpaceMember(spaceId, actor.userId);
  }

  protected recordAudit(
    actorId: string | null,
    action: string,
    targetType: string,
    targetId: string,
    diff: Record<string, unknown> = {}
  ): void {
    const evt: AuditEvent = {
      id: generateUuidV7(),
      actor_id: actorId,
      action,
      target_type: targetType,
      target_id: targetId,
      diff,
      created_at: nowIso(),
    };
    this.data.audit_events.push(evt);
  }

  protected recordUsage(spaceId: string, kind: string, amount: number = 1): void {
    const evt: UsageEvent = {
      id: generateUuidV7(),
      space_id: spaceId,
      kind,
      amount,
      created_at: nowIso(),
    };
    this.data.usage_events.push(evt);
  }

  protected assertNoHubCycle(hubId: string, proposedParentId: string | null): void {
    if (!proposedParentId) return;
    if (proposedParentId === hubId) {
      throw new RepositoryError(
        "HUB_CYCLE",
        "A hub cannot be its own parent.",
        400
      );
    }
    let cursor: string | null = proposedParentId;
    const visited = new Set<string>([hubId]);
    while (cursor) {
      if (visited.has(cursor)) {
        throw new RepositoryError(
          "HUB_CYCLE",
          "Setting parent_hub_id would create a cycle in the hub hierarchy.",
          400
        );
      }
      visited.add(cursor);
      const parent = this.data.hubs.find(
        (h) => h.id === cursor && h.deleted_at === null
      );
      cursor = parent?.parent_hub_id ?? null;
    }
  }

  // --- Users & Spaces ---

  getUserById(id: string): User | null {
    return this.data.users.find((u) => u.id === id && u.deleted_at === null) ?? null;
  }

  getUserByEmail(email: string): User | null {
    const lower = email.toLowerCase();
    return (
      this.data.users.find(
        (u) => u.email.toLowerCase() === lower && u.deleted_at === null
      ) ?? null
    );
  }

  getUserByHandle(handle: string): User | null {
    const lower = handle.toLowerCase();
    return (
      this.data.users.find(
        (u) => u.handle.toLowerCase() === lower && u.deleted_at === null
      ) ?? null
    );
  }

  listUserSpaces(userId: string): Array<{ space: Space; role: SpaceRole }> {
    const result: Array<{ space: Space; role: SpaceRole }> = [];
    for (const space of this.data.spaces) {
      if (space.deleted_at !== null) continue;
      const role = this.getSpaceRole(space.id, userId);
      if (role) {
        result.push({ space, role });
      }
    }
    return result;
  }

  getSpaceByHandle(handle: string, actor: ActorContext) {
    const space = this.data.spaces.find(
      (s) => s.handle.toLowerCase() === handle.toLowerCase() && s.deleted_at === null
    );
    if (!space) return null;
    const isMember = this.isSpaceMember(space.id, actor.userId);
    const hubs = this.data.hubs.filter(
      (h) =>
        h.space_id === space.id &&
        h.deleted_at === null &&
        (isMember || h.visibility === "public")
    );
    const members = this.data.space_members
      .filter((m) => m.space_id === space.id && m.deleted_at === null)
      .map((member) => {
        const user = this.getUserById(member.user_id);
        return user ? { member, user } : null;
      })
      .filter((x): x is { member: SpaceMember; user: User } => x !== null);
    return { space, hubs, members };
  }

  getSpaceById(id: string): Space | null {
    return this.data.spaces.find((s) => s.id === id && s.deleted_at === null) ?? null;
  }

  updateSpace(
    spaceId: string,
    patch: { name?: string; kind?: "person" | "org" },
    actor: ActorContext
  ): Space {
    const userId = this.requireSpaceMembership(spaceId, actor, ["owner", "editor"]);
    const space = this.getSpaceById(spaceId);
    if (!space) {
      throw new RepositoryError("NOT_FOUND", "Space not found.", 404);
    }
    if (patch.name !== undefined) space.name = patch.name;
    if (patch.kind !== undefined) space.kind = patch.kind;
    space.updated_at = nowIso();
    this.recordAudit(userId, "space.update", "space", space.id, patch);
    this.persist();
    return space;
  }

  listSpaceMembers(spaceId: string, actor: ActorContext) {
    this.requireSpaceMembership(spaceId, actor);
    return this.data.space_members
      .filter((m) => m.space_id === spaceId && m.deleted_at === null)
      .map((member) => {
        const user = this.getUserById(member.user_id);
        return user ? { member, user } : null;
      })
      .filter((x): x is { member: SpaceMember; user: User } => x !== null);
  }

  addSpaceMember(
    spaceId: string,
    input: { user_id?: string; email?: string; role: SpaceRole },
    actor: ActorContext
  ): SpaceMember {
    const actorId = this.requireSpaceMembership(spaceId, actor, ["owner"]);
    const targetUser = input.user_id
      ? this.getUserById(input.user_id)
      : input.email
        ? this.getUserByEmail(input.email)
        : null;
    if (!targetUser) {
      throw new RepositoryError("NOT_FOUND", "Target user not found.", 404);
    }
    const now = nowIso();
    const existing = this.data.space_members.find(
      (m) => m.space_id === spaceId && m.user_id === targetUser.id
    );
    if (existing) {
      existing.role = input.role;
      existing.deleted_at = null;
      existing.updated_at = now;
      this.recordAudit(actorId, "space.member.upsert", "space", spaceId, {
        user_id: targetUser.id,
        role: input.role,
      });
      this.persist();
      return existing;
    }
    const created: SpaceMember = {
      space_id: spaceId,
      user_id: targetUser.id,
      role: input.role,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.space_members.push(created);
    this.recordAudit(actorId, "space.member.add", "space", spaceId, {
      user_id: targetUser.id,
      role: input.role,
    });
    this.persist();
    return created;
  }

  removeSpaceMember(
    spaceId: string,
    targetUserId: string,
    actor: ActorContext
  ): void {
    const actorId = this.requireSpaceMembership(spaceId, actor, ["owner"]);
    const space = this.getSpaceById(spaceId);
    if (space?.owner_id === targetUserId) {
      throw new RepositoryError(
        "FORBIDDEN",
        "Cannot remove the space owner.",
        400
      );
    }
    const member = this.data.space_members.find(
      (m) =>
        m.space_id === spaceId &&
        m.user_id === targetUserId &&
        m.deleted_at === null
    );
    if (!member) {
      throw new RepositoryError("NOT_FOUND", "Space member not found.", 404);
    }
    member.deleted_at = nowIso();
    member.updated_at = member.deleted_at;
    this.recordAudit(actorId, "space.member.remove", "space", spaceId, {
      user_id: targetUserId,
    });
    this.persist();
  }

  // --- Hubs & Subjects ---

  getHub(hubId: string, actor: ActorContext): Hub | null {
    const hub = this.data.hubs.find(
      (h) => h.id === hubId && h.deleted_at === null
    );
    if (!hub) return null;
    if (!this.canReadVisibility(hub.space_id, hub.visibility, actor, true)) {
      return null;
    }
    return hub;
  }

  getHubGraph(hubId: string, actor: ActorContext): HubGraphResponse | null {
    const hub = this.getHub(hubId, actor);
    if (!hub) return null;
    const space = this.getSpaceById(hub.space_id);
    if (!space) return null;

    const isMember = this.isSpaceMember(hub.space_id, actor.userId);

    // Build breadcrumbs walking parent_hub_id upward
    const breadcrumbs: Array<{ id: string; title: string }> = [];
    let cursor: Hub | undefined = hub;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      breadcrumbs.unshift({ id: cursor.id, title: cursor.title });
      cursor = cursor.parent_hub_id
        ? this.data.hubs.find(
            (h) => h.id === cursor!.parent_hub_id && h.deleted_at === null
          )
        : undefined;
    }

    const subjects = this.data.subjects
      .filter((s) => s.hub_id === hub.id && s.deleted_at === null)
      .sort((a, b) => a.order - b.order);

    const visibleThreads = this.data.threads.filter(
      (t) =>
        t.hub_id === hub.id &&
        t.deleted_at === null &&
        (isMember || t.visibility === "public")
    );
    const visibleThreadIds = new Set(visibleThreads.map((t) => t.id));

    const threadNodes = visibleThreads.map((thread) => {
      const links = this.data.thread_subjects.filter(
        (ts) => ts.thread_id === thread.id
      );
      const subject_ids = links.map((l) => l.subject_id);
      const primary_subject_id =
        links.find((l) => l.is_primary)?.subject_id ?? subject_ids[0] ?? null;

      const entries = this.data.entries.filter(
        (e) => e.thread_id === thread.id && e.deleted_at === null
      );
      const versionIds = new Set(
        entries
          .map((e) => e.current_version_id)
          .filter((v): v is string => v !== null)
      );
      const passageIds = new Set(
        this.data.passages
          .filter((p) => versionIds.has(p.entry_version_id) && p.deleted_at === null)
          .map((p) => p.id)
      );
      const response_count = this.data.responses.filter(
        (r) =>
          passageIds.has(r.anchor_passage_id) &&
          r.state === "published" &&
          r.deleted_at === null
      ).length;

      return {
        thread,
        subject_ids,
        primary_subject_id,
        entry_count: entries.length,
        response_count,
        key_moment_count: entries.filter((e) => e.is_key_moment).length,
      };
    });

    // Child hubs as portal nodes (FIX #1)
    const childHubs = this.data.hubs
      .filter(
        (h) =>
          h.parent_hub_id === hub.id &&
          h.deleted_at === null &&
          (isMember || h.visibility === "public")
      )
      .map((child) => ({
        hub: child,
        thread_count: this.data.threads.filter(
          (t) =>
            t.hub_id === child.id &&
            t.deleted_at === null &&
            (isMember || t.visibility === "public")
        ).length,
        subject_count: this.data.subjects.filter(
          (s) => s.hub_id === child.id && s.deleted_at === null
        ).length,
        child_hub_count: this.data.hubs.filter(
          (g) =>
            g.parent_hub_id === child.id &&
            g.deleted_at === null &&
            (isMember || g.visibility === "public")
        ).length,
      }));

    // Map entry/passage IDs to their thread ID to resolve cross-thread links
    const entryToThread = new Map<string, string>();
    for (const e of this.data.entries) {
      if (e.thread_id && e.deleted_at === null) {
        entryToThread.set(e.id, e.thread_id);
      }
    }
    const versionToEntry = new Map<string, string>();
    for (const v of this.data.entry_versions) {
      versionToEntry.set(v.id, v.entry_id);
    }
    const passageToThread = new Map<string, string>();
    for (const p of this.data.passages) {
      if (p.deleted_at !== null) continue;
      const entryId = versionToEntry.get(p.entry_version_id);
      const tid = entryId ? entryToThread.get(entryId) : undefined;
      if (tid) passageToThread.set(p.id, tid);
    }

    const resolveThread = (refType: RefType, refId: string): string | null =>
      refType === "entry"
        ? (entryToThread.get(refId) ?? null)
        : (passageToThread.get(refId) ?? null);

    const cross_links = this.data.links
      .filter((l) => l.deleted_at === null)
      .map((link) => {
        const from_thread_id = resolveThread(link.from_ref_type, link.from_ref_id);
        const to_thread_id = resolveThread(link.to_ref_type, link.to_ref_id);
        if (
          !from_thread_id ||
          !to_thread_id ||
          from_thread_id === to_thread_id ||
          !visibleThreadIds.has(from_thread_id) ||
          !visibleThreadIds.has(to_thread_id)
        ) {
          return null;
        }
        return { link, from_thread_id, to_thread_id };
      })
      .filter(
        (x): x is { link: Link; from_thread_id: string; to_thread_id: string } =>
          x !== null
      );

    return {
      hub,
      space,
      breadcrumbs,
      subjects,
      threads: threadNodes,
      child_hubs: childHubs,
      cross_links,
    };
  }

  createHub(
    spaceId: string,
    input: {
      parent_hub_id?: string | null;
      title: string;
      summary?: string;
      visibility?: Visibility;
      layout_default?: "radial" | "list" | "grid";
      comment_policy?: "off" | "on";
      suggested_questions?: SuggestedQuestion[];
    },
    actor: ActorContext
  ): Hub {
    const actorId = this.requireSpaceMembership(spaceId, actor, [
      "owner",
      "editor",
    ]);
    const space = this.getSpaceById(spaceId);
    if (!space) {
      throw new RepositoryError("NOT_FOUND", "Space not found.", 404);
    }

    const visibility: Visibility = input.visibility ?? "draft";
    const limits = PLAN_LIMITS[space.plan];
    const spaceHubs = this.data.hubs.filter(
      (h) => h.space_id === spaceId && h.deleted_at === null
    );
    if (
      visibility === "public" &&
      limits.maxPublicHubs !== null &&
      spaceHubs.filter((h) => h.visibility === "public").length >=
        limits.maxPublicHubs
    ) {
      throw new RepositoryError(
        "PLAN_LIMIT_EXCEEDED",
        `Your ${space.plan} plan allows up to ${limits.maxPublicHubs} public hubs.`,
        402
      );
    }
    if (
      visibility !== "public" &&
      limits.maxPrivateDraftHubs !== null &&
      spaceHubs.filter((h) => h.visibility !== "public").length >=
        limits.maxPrivateDraftHubs
    ) {
      throw new RepositoryError(
        "PLAN_LIMIT_EXCEEDED",
        `Your ${space.plan} plan allows up to ${limits.maxPrivateDraftHubs} private/draft hub.`,
        402
      );
    }

    if (input.parent_hub_id) {
      const parent = this.data.hubs.find(
        (h) => h.id === input.parent_hub_id && h.deleted_at === null
      );
      if (!parent || parent.space_id !== spaceId) {
        throw new RepositoryError(
          "INVALID_PARENT",
          "parent_hub_id must belong to the same space.",
          400
        );
      }
    }

    const now = nowIso();
    const hub: Hub = {
      id: generateUuidV7(),
      space_id: spaceId,
      parent_hub_id: input.parent_hub_id ?? null,
      title: input.title,
      summary: input.summary ?? "",
      visibility,
      layout_default: input.layout_default ?? "radial",
      position: { x: 0, y: 0 },
      comment_policy: input.comment_policy ?? "off",
      suggested_questions: input.suggested_questions ?? [],
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.hubs.push(hub);
    this.recordAudit(actorId, "hub.create", "hub", hub.id, { title: hub.title });
    this.persist();
    return hub;
  }

  updateHub(
    hubId: string,
    patch: {
      parent_hub_id?: string | null;
      title?: string;
      summary?: string;
      visibility?: Visibility;
      layout_default?: "radial" | "list" | "grid";
      comment_policy?: "off" | "on";
      suggested_questions?: SuggestedQuestion[];
    },
    actor: ActorContext
  ): Hub {
    const hub = this.data.hubs.find(
      (h) => h.id === hubId && h.deleted_at === null
    );
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor, [
      "owner",
      "editor",
    ]);

    if (patch.parent_hub_id !== undefined) {
      this.assertNoHubCycle(hub.id, patch.parent_hub_id);
      hub.parent_hub_id = patch.parent_hub_id;
    }
    if (patch.title !== undefined) hub.title = patch.title;
    if (patch.summary !== undefined) hub.summary = patch.summary;
    if (patch.visibility !== undefined) hub.visibility = patch.visibility;
    if (patch.layout_default !== undefined)
      hub.layout_default = patch.layout_default;
    if (patch.comment_policy !== undefined)
      hub.comment_policy = patch.comment_policy;
    if (patch.suggested_questions !== undefined)
      hub.suggested_questions = patch.suggested_questions;
    hub.updated_at = nowIso();
    this.recordAudit(actorId, "hub.update", "hub", hub.id, patch);
    this.persist();
    return hub;
  }

  updateHubLayout(
    hubId: string,
    position: HubPosition,
    actor: ActorContext
  ): Hub {
    const hub = this.data.hubs.find(
      (h) => h.id === hubId && h.deleted_at === null
    );
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor, [
      "owner",
      "editor",
    ]);
    hub.position = position;
    hub.updated_at = nowIso();
    this.recordAudit(actorId, "hub.layout.update", "hub", hub.id, {});
    this.persist();
    return hub;
  }

  createSubject(
    hubId: string,
    input: { title: string; color_token: SubjectColorToken; order?: number },
    actor: ActorContext
  ): Subject {
    const hub = this.data.hubs.find(
      (h) => h.id === hubId && h.deleted_at === null
    );
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor, [
      "owner",
      "editor",
    ]);
    const existingCount = this.data.subjects.filter(
      (s) => s.hub_id === hubId && s.deleted_at === null
    ).length;
    const now = nowIso();
    const subject: Subject = {
      id: generateUuidV7(),
      hub_id: hubId,
      title: input.title,
      color_token: input.color_token,
      order: input.order ?? existingCount,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.subjects.push(subject);
    this.recordAudit(actorId, "subject.create", "subject", subject.id, {
      title: subject.title,
      color_token: subject.color_token,
    });
    this.persist();
    return subject;
  }

  updateSubject(
    subjectId: string,
    patch: { title?: string; color_token?: SubjectColorToken; order?: number },
    actor: ActorContext
  ): Subject {
    const subject = this.data.subjects.find(
      (s) => s.id === subjectId && s.deleted_at === null
    );
    if (!subject) {
      throw new RepositoryError("NOT_FOUND", "Subject not found.", 404);
    }
    const hub = this.data.hubs.find((h) => h.id === subject.hub_id);
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Parent hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor, [
      "owner",
      "editor",
    ]);
    if (patch.title !== undefined) subject.title = patch.title;
    if (patch.color_token !== undefined) subject.color_token = patch.color_token;
    if (patch.order !== undefined) subject.order = patch.order;
    subject.updated_at = nowIso();
    this.recordAudit(actorId, "subject.update", "subject", subject.id, patch);
    this.persist();
    return subject;
  }

  // --- Threads & Sections ---

  getThreadDetail(
    threadId: string,
    actor: ActorContext
  ): ThreadDetailResponse | null {
    const thread = this.data.threads.find(
      (t) => t.id === threadId && t.deleted_at === null
    );
    if (!thread) return null;
    const hub = this.data.hubs.find(
      (h) => h.id === thread.hub_id && h.deleted_at === null
    );
    if (!hub) return null;
    if (!this.canReadVisibility(hub.space_id, thread.visibility, actor, true)) {
      return null;
    }
    if (!this.canReadVisibility(hub.space_id, hub.visibility, actor, true)) {
      return null;
    }
    const space = this.getSpaceById(hub.space_id);
    if (!space) return null;

    const subjects = this.data.thread_subjects
      .filter((ts) => ts.thread_id === thread.id)
      .map((ts) => {
        const subject = this.data.subjects.find(
          (s) => s.id === ts.subject_id && s.deleted_at === null
        );
        return subject ? { subject, is_primary: ts.is_primary } : null;
      })
      .filter((x): x is { subject: Subject; is_primary: boolean } => x !== null);

    const sections = this.data.thread_sections
      .filter((s) => s.thread_id === thread.id && s.deleted_at === null)
      .sort((a, b) => a.position - b.position);

    const entriesRaw = this.data.entries.filter(
      (e) => e.thread_id === thread.id && e.deleted_at === null
    );

    const sortedEntries = [...entriesRaw].sort((a, b) => {
      if (thread.entry_order === "manual") {
        return a.position_in_thread - b.position_in_thread;
      }
      const keyA =
        thread.entry_order === "event_date"
          ? (a.event_date ?? a.source_date ?? "")
          : (a.source_date ?? a.event_date ?? "");
      const keyB =
        thread.entry_order === "event_date"
          ? (b.event_date ?? b.source_date ?? "")
          : (b.source_date ?? b.event_date ?? "");
      if (keyA !== keyB) return keyA.localeCompare(keyB);
      return a.position_in_thread - b.position_in_thread;
    });

    const entries = sortedEntries.map((entry) => {
      const current_version = entry.current_version_id
        ? (this.data.entry_versions.find(
            (v) => v.id === entry.current_version_id
          ) ?? null)
        : null;
      const media = this.data.media.filter(
        (m) => m.entry_id === entry.id && m.deleted_at === null
      );
      const passages = current_version
        ? this.data.passages.filter(
            (p) =>
              p.entry_version_id === current_version.id && p.deleted_at === null
          )
        : [];
      const passageIds = new Set(passages.map((p) => p.id));
      const notes = this.data.notes.filter(
        (n) =>
          n.deleted_at === null &&
          ((n.target_type === "entry" && n.target_id === entry.id) ||
            (n.target_type === "passage" && passageIds.has(n.target_id)))
      );
      const links = this.data.links.filter(
        (l) =>
          l.deleted_at === null &&
          ((l.from_ref_type === "entry" && l.from_ref_id === entry.id) ||
            (l.to_ref_type === "entry" && l.to_ref_id === entry.id) ||
            (l.from_ref_type === "passage" && passageIds.has(l.from_ref_id)) ||
            (l.to_ref_type === "passage" && passageIds.has(l.to_ref_id)))
      );
      const response_count = this.data.responses.filter(
        (r) =>
          passageIds.has(r.anchor_passage_id) &&
          r.state === "published" &&
          r.deleted_at === null
      ).length;

      return {
        entry,
        current_version,
        media,
        passages,
        notes,
        links,
        response_count,
      };
    });

    const notes = this.data.notes.filter(
      (n) =>
        n.target_type === "thread" &&
        n.target_id === thread.id &&
        n.deleted_at === null
    );

    return {
      thread,
      hub,
      space,
      subjects,
      sections,
      entries,
      notes,
    };
  }

  createThread(
    hubId: string,
    input: {
      title: string;
      summary?: string;
      layout_default?: ThreadLayout;
      entry_order?: "source_date" | "event_date" | "manual";
      visibility?: Visibility;
      subject_ids?: string[];
      primary_subject_id?: string;
    },
    actor: ActorContext
  ): Thread {
    const hub = this.data.hubs.find(
      (h) => h.id === hubId && h.deleted_at === null
    );
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor);
    const now = nowIso();
    const visibility: Visibility = input.visibility ?? "draft";
    const thread: Thread = {
      id: generateUuidV7(),
      hub_id: hubId,
      title: input.title,
      summary: input.summary ?? "",
      layout_default: input.layout_default ?? "line",
      entry_order: input.entry_order ?? "source_date",
      visibility,
      status: visibility === "draft" ? "draft" : "published",
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.threads.push(thread);

    const subjectIds = input.subject_ids ?? [];
    for (let i = 0; i < subjectIds.length; i++) {
      const sid = subjectIds[i]!;
      const isPrimary = input.primary_subject_id
        ? sid === input.primary_subject_id
        : i === 0;
      const ts: ThreadSubject = {
        thread_id: thread.id,
        subject_id: sid,
        is_primary: isPrimary,
        created_at: now,
      };
      this.data.thread_subjects.push(ts);
    }

    this.recordAudit(actorId, "thread.create", "thread", thread.id, {
      title: thread.title,
    });
    this.persist();
    return thread;
  }

  updateThread(
    threadId: string,
    patch: {
      title?: string;
      summary?: string;
      layout_default?: ThreadLayout;
      entry_order?: "source_date" | "event_date" | "manual";
      visibility?: Visibility;
      subject_ids?: string[];
      primary_subject_id?: string | null;
    },
    actor: ActorContext
  ): Thread {
    const thread = this.data.threads.find(
      (t) => t.id === threadId && t.deleted_at === null
    );
    if (!thread) {
      throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
    }
    const hub = this.data.hubs.find((h) => h.id === thread.hub_id);
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor);
    if (patch.title !== undefined) thread.title = patch.title;
    if (patch.summary !== undefined) thread.summary = patch.summary;
    if (patch.layout_default !== undefined)
      thread.layout_default = patch.layout_default;
    if (patch.entry_order !== undefined) thread.entry_order = patch.entry_order;
    if (patch.visibility !== undefined) thread.visibility = patch.visibility;
    const now = nowIso();
    if (patch.subject_ids !== undefined) {
      this.data.thread_subjects = this.data.thread_subjects.filter(
        (ts) => ts.thread_id !== thread.id
      );
      for (let i = 0; i < patch.subject_ids.length; i++) {
        const sid = patch.subject_ids[i]!;
        const isPrimary = patch.primary_subject_id
          ? sid === patch.primary_subject_id
          : i === 0;
        this.data.thread_subjects.push({
          thread_id: thread.id,
          subject_id: sid,
          is_primary: isPrimary,
          created_at: now,
        });
      }
    }
    thread.updated_at = now;
    this.recordAudit(actorId, "thread.update", "thread", thread.id, patch);
    this.persist();
    return thread;
  }

  publishThread(threadId: string, actor: ActorContext): Thread {
    const thread = this.data.threads.find(
      (t) => t.id === threadId && t.deleted_at === null
    );
    if (!thread) {
      throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
    }
    const hub = this.data.hubs.find((h) => h.id === thread.hub_id);
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor, [
      "owner",
      "editor",
    ]);
    thread.status = "published";
    if (thread.visibility === "draft") {
      thread.visibility = "public";
    }
    thread.updated_at = nowIso();
    this.recordAudit(actorId, "thread.publish", "thread", thread.id, {});
    this.persist();
    return thread;
  }

  unpublishThread(threadId: string, actor: ActorContext): Thread {
    const thread = this.data.threads.find(
      (t) => t.id === threadId && t.deleted_at === null
    );
    if (!thread) {
      throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
    }
    const hub = this.data.hubs.find((h) => h.id === thread.hub_id);
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor, [
      "owner",
      "editor",
    ]);
    thread.status = "draft";
    thread.visibility = "draft";
    thread.updated_at = nowIso();
    this.recordAudit(actorId, "thread.unpublish", "thread", thread.id, {});
    this.persist();
    return thread;
  }

  createThreadSection(
    threadId: string,
    input: {
      title: string;
      kind: ThreadSectionKind;
      position?: number;
      event_date?: string | null;
    },
    actor: ActorContext
  ): ThreadSection {
    const thread = this.data.threads.find(
      (t) => t.id === threadId && t.deleted_at === null
    );
    if (!thread) {
      throw new RepositoryError("NOT_FOUND", "Thread not found.", 404);
    }
    const hub = this.data.hubs.find((h) => h.id === thread.hub_id);
    if (!hub) {
      throw new RepositoryError("NOT_FOUND", "Hub not found.", 404);
    }
    const actorId = this.requireSpaceMembership(hub.space_id, actor);
    const existingCount = this.data.thread_sections.filter(
      (s) => s.thread_id === threadId && s.deleted_at === null
    ).length;
    const now = nowIso();
    const section: ThreadSection = {
      id: generateUuidV7(),
      thread_id: threadId,
      title: input.title,
      kind: input.kind,
      position: input.position ?? existingCount,
      event_date: input.event_date ?? null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.thread_sections.push(section);
    this.recordAudit(actorId, "thread_section.create", "thread_section", section.id, {
      title: section.title,
      kind: section.kind,
    });
    this.persist();
    return section;
  }

  // --- Entries, Immutable Versions & Media ---

  getEntry(entryId: string, actor: ActorContext) {
    const entry = this.data.entries.find(
      (e) => e.id === entryId && e.deleted_at === null
    );
    if (!entry) return null;

    if (entry.thread_id === null) {
      if (!this.isSpaceMember(entry.space_id, actor.userId)) {
        return null;
      }
    } else {
      const thread = this.data.threads.find(
        (t) => t.id === entry.thread_id && t.deleted_at === null
      );
      if (!thread) return null;
      if (!this.canReadVisibility(entry.space_id, thread.visibility, actor, true)) {
        return null;
      }
    }

    const current_version = entry.current_version_id
      ? (this.data.entry_versions.find(
          (v) => v.id === entry.current_version_id
        ) ?? null)
      : null;
    const media = this.data.media.filter(
      (m) => m.entry_id === entry.id && m.deleted_at === null
    );
    const passages = current_version
      ? this.data.passages.filter(
          (p) =>
            p.entry_version_id === current_version.id && p.deleted_at === null
        )
      : [];
    const notes = this.data.notes.filter(
      (n) =>
        n.target_type === "entry" &&
        n.target_id === entry.id &&
        n.deleted_at === null
    );
    return { entry, current_version, media, passages, notes };
  }

  listEntryVersions(entryId: string, actor: ActorContext): EntryVersion[] {
    const resolved = this.getEntry(entryId, actor);
    if (!resolved) {
      throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
    }
    return this.data.entry_versions
      .filter((v) => v.entry_id === entryId)
      .sort((a, b) => a.version_no - b.version_no);
  }

  createEntry(
    input: {
      space_id: string;
      thread_id: string | null;
      section_id?: string | null;
      kind: EntryKind;
      title: string;
      source_name: string;
      source_url?: string | null;
      source_date?: string | null;
      event_date?: string | null;
      position_in_thread?: number;
      is_key_moment?: boolean;
      content_rights?: ContentRights;
      body: string;
      context_before?: string | null;
      context_after?: string | null;
      transcript?: TranscriptSegment[] | null;
      quote_summary?: string | null;
      edit_note?: string | null;
      media?: {
        kind: MediaKind;
        storage_key: string;
        duration_s?: number | null;
        mime: string;
        checksum: string;
        crop_box?: CropBox | null;
      };
    },
    actor: ActorContext
  ) {
    const actorId = this.requireSpaceMembership(input.space_id, actor);
    const space = this.getSpaceById(input.space_id);
    if (!space) {
      throw new RepositoryError("NOT_FOUND", "Space not found.", 404);
    }
    const limits = PLAN_LIMITS[space.plan];
    const activeEntries = this.data.entries.filter(
      (e) => e.space_id === input.space_id && e.deleted_at === null
    ).length;
    if (limits.maxEntries !== null && activeEntries >= limits.maxEntries) {
      throw new RepositoryError(
        "PLAN_LIMIT_EXCEEDED",
        `Your ${space.plan} plan allows up to ${limits.maxEntries} entries.`,
        402
      );
    }

    const contentRights: ContentRights = input.content_rights ?? "public_record";
    const fairUse = validateContentRightsExcerpt({
      content_rights: contentRights,
      body: input.body,
      context_before: input.context_before,
      context_after: input.context_after,
      source_url: input.source_url,
    });
    if (!fairUse.valid) {
      throw new RepositoryError(
        "FAIR_USE_VIOLATION",
        fairUse.errors.join(" "),
        422,
        { errors: fairUse.errors }
      );
    }

    const now = nowIso();
    const entryId = generateUuidV7();
    const versionId = generateUuidV7();
    const position =
      input.position_in_thread ??
      (input.thread_id
        ? this.data.entries.filter(
            (e) => e.thread_id === input.thread_id && e.deleted_at === null
          ).length
        : 0);

    const entry: Entry = {
      id: entryId,
      space_id: input.space_id,
      thread_id: input.thread_id,
      section_id: input.section_id ?? null,
      kind: input.kind,
      title: input.title,
      source_name: input.source_name,
      source_url: input.source_url ?? null,
      source_date: input.source_date ?? null,
      event_date: input.event_date ?? null,
      added_at: now,
      current_version_id: versionId,
      position_in_thread: position,
      is_key_moment: input.is_key_moment ?? false,
      content_rights: contentRights,
      withdrawn_at: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };

    const version: EntryVersion = {
      id: versionId,
      entry_id: entryId,
      version_no: 1,
      body: input.body,
      context_before: input.context_before ?? null,
      context_after: input.context_after ?? null,
      transcript: input.transcript ?? null,
      quote_summary: input.quote_summary ?? null,
      edited_by: actorId,
      edit_note: input.edit_note ?? "Initial capture",
      created_at: now,
    };

    let createdMedia: Media | null = null;
    if (input.media) {
      createdMedia = {
        id: generateUuidV7(),
        entry_id: entryId,
        kind: input.media.kind,
        storage_key: input.media.storage_key,
        duration_s: input.media.duration_s ?? null,
        mime: input.media.mime,
        checksum: input.media.checksum,
        crop_box: input.media.crop_box ?? null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      this.data.media.push(createdMedia);
    }

    this.data.entries.push(entry);
    this.data.entry_versions.push(version);
    this.recordAudit(actorId, "entry.create", "entry", entry.id, {
      title: entry.title,
      kind: entry.kind,
    });
    this.persist();
    return { entry, version, media: createdMedia };
  }

  updateEntry(
    entryId: string,
    patch: {
      section_id?: string | null;
      title?: string;
      source_name?: string;
      source_url?: string | null;
      source_date?: string | null;
      event_date?: string | null;
      position_in_thread?: number;
      is_key_moment?: boolean;
      content_rights?: ContentRights;
      body?: string;
      context_before?: string | null;
      context_after?: string | null;
      transcript?: TranscriptSegment[] | null;
      quote_summary?: string | null;
      edit_note?: string | null;
    },
    actor: ActorContext
  ) {
    const entry = this.data.entries.find(
      (e) => e.id === entryId && e.deleted_at === null
    );
    if (!entry) {
      throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
    }
    const actorId = this.requireSpaceMembership(entry.space_id, actor);
    const parentThread = entry.thread_id
      ? this.data.threads.find((t) => t.id === entry.thread_id)
      : null;
    const isPublished = parentThread?.status === "published";

    const currentVersion = entry.current_version_id
      ? (this.data.entry_versions.find(
          (v) => v.id === entry.current_version_id
        ) ?? null)
      : null;

    const contentChanged =
      patch.body !== undefined ||
      patch.context_before !== undefined ||
      patch.context_after !== undefined ||
      patch.transcript !== undefined ||
      patch.quote_summary !== undefined;

    // Principle 5: Honest history — published edits require a non-empty edit_note
    if (isPublished && contentChanged && !patch.edit_note?.trim()) {
      throw new RepositoryError(
        "EDIT_NOTE_REQUIRED",
        "An edit_note is required when editing an entry in a published thread.",
        422
      );
    }

    const nextRights = patch.content_rights ?? entry.content_rights;
    const nextSourceUrl =
      patch.source_url !== undefined ? patch.source_url : entry.source_url;
    const nextBody = patch.body ?? currentVersion?.body ?? "";
    const nextContextBefore =
      patch.context_before !== undefined
        ? patch.context_before
        : (currentVersion?.context_before ?? null);
    const nextContextAfter =
      patch.context_after !== undefined
        ? patch.context_after
        : (currentVersion?.context_after ?? null);

    const fairUse = validateContentRightsExcerpt({
      content_rights: nextRights,
      body: nextBody,
      context_before: nextContextBefore,
      context_after: nextContextAfter,
      source_url: nextSourceUrl,
    });
    if (!fairUse.valid) {
      throw new RepositoryError(
        "FAIR_USE_VIOLATION",
        fairUse.errors.join(" "),
        422,
        { errors: fairUse.errors }
      );
    }

    if (patch.section_id !== undefined) entry.section_id = patch.section_id;
    if (patch.title !== undefined) entry.title = patch.title;
    if (patch.source_name !== undefined) entry.source_name = patch.source_name;
    if (patch.source_url !== undefined) entry.source_url = patch.source_url;
    if (patch.source_date !== undefined) entry.source_date = patch.source_date;
    if (patch.event_date !== undefined) entry.event_date = patch.event_date;
    if (patch.position_in_thread !== undefined)
      entry.position_in_thread = patch.position_in_thread;
    if (patch.is_key_moment !== undefined)
      entry.is_key_moment = patch.is_key_moment;
    entry.content_rights = nextRights;

    const now = nowIso();
    let newVersion: EntryVersion | null = null;
    if (contentChanged) {
      const maxVer = this.data.entry_versions
        .filter((v) => v.entry_id === entry.id)
        .reduce((max, v) => Math.max(max, v.version_no), 0);
      newVersion = {
        id: generateUuidV7(),
        entry_id: entry.id,
        version_no: maxVer + 1,
        body: nextBody,
        context_before: nextContextBefore,
        context_after: nextContextAfter,
        transcript:
          patch.transcript !== undefined
            ? patch.transcript
            : (currentVersion?.transcript ?? null),
        quote_summary:
          patch.quote_summary !== undefined
            ? patch.quote_summary
            : (currentVersion?.quote_summary ?? null),
        edited_by: actorId,
        edit_note: patch.edit_note ?? null,
        created_at: now,
      };
      this.data.entry_versions.push(newVersion);
      entry.current_version_id = newVersion.id;
    }

    entry.updated_at = now;
    this.recordAudit(actorId, "entry.update", "entry", entry.id, {
      version_no: newVersion?.version_no,
      edit_note: patch.edit_note ?? null,
    });
    this.persist();
    return { entry, version: newVersion ?? currentVersion };
  }

  withdrawEntry(entryId: string, reason: string, actor: ActorContext): Entry {
    const entry = this.data.entries.find(
      (e) => e.id === entryId && e.deleted_at === null
    );
    if (!entry) {
      throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
    }
    const actorId = this.requireSpaceMembership(entry.space_id, actor, [
      "owner",
      "editor",
    ]);
    const now = nowIso();
    entry.withdrawn_at = now;
    entry.updated_at = now;
    this.recordAudit(actorId, "entry.withdraw", "entry", entry.id, { reason });
    this.persist();
    return entry;
  }

  listInbox(spaceId: string, actor: ActorContext) {
    this.requireSpaceMembership(spaceId, actor);
    return this.data.entries
      .filter(
        (e) =>
          e.space_id === spaceId &&
          e.thread_id === null &&
          e.deleted_at === null
      )
      .sort((a, b) => b.added_at.localeCompare(a.added_at))
      .map((entry) => ({
        entry,
        current_version: entry.current_version_id
          ? (this.data.entry_versions.find(
              (v) => v.id === entry.current_version_id
            ) ?? null)
          : null,
        media: this.data.media.filter(
          (m) => m.entry_id === entry.id && m.deleted_at === null
        ),
      }));
  }

  fileInboxEntry(
    entryId: string,
    input: {
      thread_id: string;
      section_id?: string | null;
      position_in_thread?: number;
      is_key_moment?: boolean;
    },
    actor: ActorContext
  ): Entry {
    const entry = this.data.entries.find(
      (e) => e.id === entryId && e.deleted_at === null
    );
    if (!entry) {
      throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
    }
    const actorId = this.requireSpaceMembership(entry.space_id, actor);
    const thread = this.data.threads.find(
      (t) => t.id === input.thread_id && t.deleted_at === null
    );
    if (!thread) {
      throw new RepositoryError("NOT_FOUND", "Target thread not found.", 404);
    }
    entry.thread_id = input.thread_id;
    entry.section_id = input.section_id ?? null;
    if (input.position_in_thread !== undefined) {
      entry.position_in_thread = input.position_in_thread;
    }
    if (input.is_key_moment !== undefined) {
      entry.is_key_moment = input.is_key_moment;
    }
    entry.updated_at = nowIso();
    this.recordAudit(actorId, "inbox.file", "entry", entry.id, {
      thread_id: input.thread_id,
    });
    this.persist();
    return entry;
  }

  // --- Passages, Notes, Links ---

  createPassage(
    entryId: string,
    input: {
      entry_version_id?: string;
      start_offset: number;
      end_offset: number;
      text: string;
      speaker?: string | null;
      timecode_start?: number | null;
      timecode_end?: number | null;
    },
    actor: ActorContext
  ): Passage {
    const resolved = this.getEntry(entryId, actor);
    if (!resolved) {
      throw new RepositoryError("NOT_FOUND", "Entry not found.", 404);
    }
    const actorId = this.requireUser(actor);
    const versionId =
      input.entry_version_id ?? resolved.entry.current_version_id;
    if (!versionId) {
      throw new RepositoryError(
        "INVALID_STATE",
        "Entry has no active version.",
        400
      );
    }
    const now = nowIso();
    const passage: Passage = {
      id: generateUuidV7(),
      entry_version_id: versionId,
      start_offset: input.start_offset,
      end_offset: input.end_offset,
      text: input.text,
      speaker: input.speaker ?? null,
      timecode_start: input.timecode_start ?? null,
      timecode_end: input.timecode_end ?? null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.passages.push(passage);
    this.recordAudit(actorId, "passage.create", "passage", passage.id, {
      entry_id: entryId,
    });
    this.persist();
    return passage;
  }

  getPassage(passageId: string, actor: ActorContext): Passage | null {
    const passage = this.data.passages.find(
      (p) => p.id === passageId && p.deleted_at === null
    );
    if (!passage) return null;
    const version = this.data.entry_versions.find(
      (v) => v.id === passage.entry_version_id
    );
    if (!version) return null;
    const entry = this.getEntry(version.entry_id, actor);
    return entry ? passage : null;
  }

  createNote(
    input: {
      target_type: NoteTargetType;
      target_id: string;
      body: string;
      framing_tag?: string | null;
    },
    actor: ActorContext
  ): Note {
    const actorId = this.requireUser(actor);
    const now = nowIso();
    const note: Note = {
      id: generateUuidV7(),
      author_id: actorId,
      target_type: input.target_type,
      target_id: input.target_id,
      body: input.body,
      framing_tag: input.framing_tag ?? null,
      edit_history: [],
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.notes.push(note);
    this.recordAudit(actorId, "note.create", "note", note.id, {
      target_type: input.target_type,
      target_id: input.target_id,
    });
    this.persist();
    return note;
  }

  updateNote(
    noteId: string,
    patch: { body: string; framing_tag?: string | null; edit_note?: string | null },
    actor: ActorContext
  ): Note {
    const actorId = this.requireUser(actor);
    const note = this.data.notes.find(
      (n) => n.id === noteId && n.deleted_at === null
    );
    if (!note) {
      throw new RepositoryError("NOT_FOUND", "Note not found.", 404);
    }
    if (note.author_id !== actorId) {
      throw new RepositoryError("FORBIDDEN", "Only the note author may edit this note.", 403);
    }
    const now = nowIso();
    note.edit_history.push({
      edited_at: now,
      edited_by: actorId,
      previous_body: note.body,
      edit_note: patch.edit_note ?? null,
    });
    note.body = patch.body;
    if (patch.framing_tag !== undefined) note.framing_tag = patch.framing_tag;
    note.updated_at = now;
    this.recordAudit(actorId, "note.update", "note", note.id, {});
    this.persist();
    return note;
  }

  deleteNote(noteId: string, actor: ActorContext): void {
    const actorId = this.requireUser(actor);
    const note = this.data.notes.find(
      (n) => n.id === noteId && n.deleted_at === null
    );
    if (!note) {
      throw new RepositoryError("NOT_FOUND", "Note not found.", 404);
    }
    if (note.author_id !== actorId) {
      throw new RepositoryError("FORBIDDEN", "Only the note author may delete this note.", 403);
    }
    note.deleted_at = nowIso();
    note.updated_at = note.deleted_at;
    this.recordAudit(actorId, "note.delete", "note", note.id, {});
    this.persist();
  }

  createLink(
    input: {
      from_ref_type: RefType;
      from_ref_id: string;
      to_ref_type: RefType;
      to_ref_id: string;
      label: string;
    },
    actor: ActorContext
  ): Link {
    const actorId = this.requireUser(actor);
    const now = nowIso();
    const link: Link = {
      id: generateUuidV7(),
      from_ref_type: input.from_ref_type,
      from_ref_id: input.from_ref_id,
      to_ref_type: input.to_ref_type,
      to_ref_id: input.to_ref_id,
      label: input.label,
      created_by: actorId,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.links.push(link);
    this.recordAudit(actorId, "link.create", "link", link.id, {
      label: link.label,
    });
    this.persist();
    return link;
  }

  deleteLink(linkId: string, actor: ActorContext): void {
    const actorId = this.requireUser(actor);
    const link = this.data.links.find(
      (l) => l.id === linkId && l.deleted_at === null
    );
    if (!link) {
      throw new RepositoryError("NOT_FOUND", "Link not found.", 404);
    }
    link.deleted_at = nowIso();
    link.updated_at = link.deleted_at;
    this.recordAudit(actorId, "link.delete", "link", link.id, {});
    this.persist();
  }

  listLinksForThread(threadId: string, actor: ActorContext): Link[] {
    const detail = this.getThreadDetail(threadId, actor);
    if (!detail) return [];
    const seen = new Map<string, Link>();
    for (const item of detail.entries) {
      for (const l of item.links) {
        seen.set(l.id, l);
      }
    }
    return [...seen.values()];
  }

  // --- Responses & Guaranteed Right of Reply ---

  protected hydrateResponse(response: ResponseRecord): ResponseWithFlag {
    const author = this.getUserById(response.author_id);
    const space = this.getSpaceById(response.space_id);
    if (!author || !space) {
      throw new RepositoryError(
        "DATA_INTEGRITY",
        "Response author or space missing.",
        500
      );
    }
    const reply_flag =
      this.data.reply_flags.find(
        (rf) => rf.response_id === response.id && rf.deleted_at === null
      ) ?? null;
    const reply_flag_author = reply_flag
      ? this.getUserById(reply_flag.by_author_id)
      : null;
    const thread =
      this.data.threads.find(
        (t) => t.id === response.thread_id && t.deleted_at === null
      ) ?? null;
    return {
      response,
      author,
      space,
      reply_flag,
      reply_flag_author,
      thread,
    };
  }

  createResponse(
    passageId: string,
    input: {
      space_id: string;
      thread_id?: string;
      title?: string;
      body: string;
      has_sources?: boolean;
      source_url?: string | null;
    },
    actor: ActorContext
  ): ResponseWithFlag {
    const actorId = this.requireSpaceMembership(input.space_id, actor);
    const passage = this.getPassage(passageId, actor);
    if (!passage) {
      throw new RepositoryError("NOT_FOUND", "Anchor passage not found.", 404);
    }
    const version = this.data.entry_versions.find(
      (v) => v.id === passage.entry_version_id
    );
    const entry = version
      ? this.data.entries.find((e) => e.id === version.entry_id)
      : null;
    const quotedSpace = entry ? this.getSpaceById(entry.space_id) : null;
    if (!version || !entry || !quotedSpace) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Anchor provenance not found.",
        404
      );
    }

    const now = nowIso();
    let responseThreadId = input.thread_id;
    if (!responseThreadId) {
      // Auto-create a response thread inside the responder's first hub (or create one)
      let responderHub = this.data.hubs.find(
        (h) => h.space_id === input.space_id && h.deleted_at === null
      );
      if (!responderHub) {
        responderHub = this.createHub(
          input.space_id,
          { title: "Responses", visibility: "public" },
          actor
        );
      }
      const responseThread = this.createThread(
        responderHub.id,
        {
          title: input.title ?? `Response to ${entry.title}`,
          summary: input.body.slice(0, 400),
          visibility: "public",
        },
        actor
      );
      responseThread.status = "published";
      responseThreadId = responseThread.id;

      this.createEntry(
        {
          space_id: input.space_id,
          thread_id: responseThreadId,
          kind: "document",
          title: input.title ?? `Response to ${entry.title}`,
          source_name: this.getSpaceById(input.space_id)?.name ?? "Response",
          source_url: input.source_url ?? null,
          source_date: now.slice(0, 10),
          content_rights: "owned",
          body: input.body,
        },
        actor
      );
    }

    const response: ResponseRecord = {
      id: generateUuidV7(),
      space_id: input.space_id,
      thread_id: responseThreadId,
      anchor_passage_id: passage.id,
      anchor_version_id: version.id,
      anchor_snapshot_text: passage.text,
      author_id: actorId,
      has_sources: input.has_sources ?? Boolean(input.source_url),
      state: "published",
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.responses.push(response);

    // Principle 4 + FIX #3: notify quoted author and initialize ReplyFlag in 'notified' state
    const replyFlag: ReplyFlag = {
      id: generateUuidV7(),
      response_id: response.id,
      by_author_id: quotedSpace.owner_id,
      body: null,
      reply_thread_id: null,
      canonical_group_id: null,
      responder_reply_body: null,
      state: "notified",
      notified_at: now,
      answered_at: null,
      edit_history: [],
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.reply_flags.push(replyFlag);

    this.data.notifications.push({
      id: generateUuidV7(),
      user_id: quotedSpace.owner_id,
      kind: "response.created",
      payload: {
        response_id: response.id,
        passage_id: passage.id,
        entry_id: entry.id,
        responder_id: actorId,
      },
      read_at: null,
      created_at: now,
    });

    this.recordAudit(actorId, "response.create", "response", response.id, {
      anchor_passage_id: passage.id,
      anchor_version_id: version.id,
    });
    this.persist();
    return this.hydrateResponse(response);
  }

  listPassageResponses(
    passageId: string,
    actor: ActorContext
  ): ResponseWithFlag[] {
    const passage = this.getPassage(passageId, actor);
    if (!passage) return [];
    const responses = this.data.responses.filter(
      (r) =>
        r.anchor_passage_id === passageId &&
        r.state === "published" &&
        r.deleted_at === null
    );
    // FIX #3: Sort source-backed responses first, then newest first
    responses.sort((a, b) => {
      if (a.has_sources !== b.has_sources) {
        return a.has_sources ? -1 : 1;
      }
      return b.created_at.localeCompare(a.created_at);
    });
    return responses.map((r) => this.hydrateResponse(r));
  }

  getResponse(responseId: string, actor: ActorContext): ResponseWithFlag | null {
    const response = this.data.responses.find(
      (r) => r.id === responseId && r.deleted_at === null
    );
    if (!response) return null;
    if (
      response.state !== "published" &&
      !this.isSpaceMember(response.space_id, actor.userId)
    ) {
      return null;
    }
    return this.hydrateResponse(response);
  }

  upsertReplyFlag(
    responseId: string,
    input: {
      body: string;
      reply_thread_id?: string | null;
      canonical_group_id?: string | null;
      apply_to_response_ids?: string[];
    },
    actor: ActorContext
  ): ReplyFlag {
    const actorId = this.requireUser(actor);
    const response = this.data.responses.find(
      (r) => r.id === responseId && r.deleted_at === null
    );
    if (!response) {
      throw new RepositoryError("NOT_FOUND", "Response not found.", 404);
    }
    const version = this.data.entry_versions.find(
      (v) => v.id === response.anchor_version_id
    );
    const entry = version
      ? this.data.entries.find((e) => e.id === version.entry_id)
      : null;
    if (!entry || !this.isSpaceMember(entry.space_id, actorId)) {
      throw new RepositoryError(
        "FORBIDDEN",
        "Only the quoted thread's space members may set the Author's Reply Flag.",
        403
      );
    }

    const now = nowIso();
    const canonicalGroupId =
      input.canonical_group_id ??
      (input.apply_to_response_ids && input.apply_to_response_ids.length > 0
        ? generateUuidV7()
        : null);

    const targetResponseIds = new Set<string>([
      responseId,
      ...(input.apply_to_response_ids ?? []),
    ]);

    let primaryFlag: ReplyFlag | null = null;
    for (const targetRespId of targetResponseIds) {
      let flag = this.data.reply_flags.find(
        (rf) => rf.response_id === targetRespId && rf.deleted_at === null
      );
      if (!flag) {
        flag = {
          id: generateUuidV7(),
          response_id: targetRespId,
          by_author_id: actorId,
          body: input.body,
          reply_thread_id: input.reply_thread_id ?? null,
          canonical_group_id: canonicalGroupId,
          responder_reply_body: null,
          state: "answered",
          notified_at: now,
          answered_at: now,
          edit_history: [],
          created_at: now,
          updated_at: now,
          deleted_at: null,
        };
        this.data.reply_flags.push(flag);
      } else {
        if (flag.body !== null && flag.body !== input.body) {
          flag.edit_history.push({
            edited_at: now,
            edited_by: actorId,
            previous_body: flag.body,
          });
        }
        flag.by_author_id = actorId;
        flag.body = input.body;
        if (input.reply_thread_id !== undefined) {
          flag.reply_thread_id = input.reply_thread_id;
        }
        if (canonicalGroupId !== null) {
          flag.canonical_group_id = canonicalGroupId;
        }
        flag.state = "answered";
        flag.answered_at = flag.answered_at ?? now;
        flag.updated_at = now;
      }
      if (targetRespId === responseId) {
        primaryFlag = flag;
      }
    }

    // Also update any other flags already sharing the same canonical_group_id (FIX #3)
    if (canonicalGroupId) {
      for (const rf of this.data.reply_flags) {
        if (
          rf.canonical_group_id === canonicalGroupId &&
          !targetResponseIds.has(rf.response_id) &&
          rf.deleted_at === null
        ) {
          if (rf.body !== null && rf.body !== input.body) {
            rf.edit_history.push({
              edited_at: now,
              edited_by: actorId,
              previous_body: rf.body,
            });
          }
          rf.body = input.body;
          rf.state = "answered";
          rf.answered_at = rf.answered_at ?? now;
          rf.updated_at = now;
        }
      }
    }

    this.recordAudit(actorId, "reply_flag.upsert", "reply_flag", primaryFlag!.id, {
      response_id: responseId,
      canonical_group_id: canonicalGroupId,
    });
    this.persist();
    return primaryFlag!;
  }

  getReplyFlag(responseId: string, _actor: ActorContext): ReplyFlag | null {
    return (
      this.data.reply_flags.find(
        (rf) => rf.response_id === responseId && rf.deleted_at === null
      ) ?? null
    );
  }

  addResponderReply(
    responseId: string,
    body: string,
    actor: ActorContext
  ): ReplyFlag {
    const actorId = this.requireUser(actor);
    const response = this.data.responses.find(
      (r) => r.id === responseId && r.deleted_at === null
    );
    if (!response) {
      throw new RepositoryError("NOT_FOUND", "Response not found.", 404);
    }
    if (response.author_id !== actorId) {
      throw new RepositoryError(
        "FORBIDDEN",
        "Only the original responder may add a follow-up reply.",
        403
      );
    }
    const flag = this.data.reply_flags.find(
      (rf) => rf.response_id === responseId && rf.deleted_at === null
    );
    if (!flag || flag.state !== "answered") {
      throw new RepositoryError(
        "INVALID_STATE",
        "Cannot reply before the author has published a Reply Flag.",
        409
      );
    }
    flag.responder_reply_body = body;
    flag.updated_at = nowIso();
    this.recordAudit(actorId, "reply_flag.responder_reply", "reply_flag", flag.id, {});
    this.persist();
    return flag;
  }

  // --- Reactions, Follows, Notifications, Reports, Audio, Pronunciations, Export ---

  putReaction(
    passageId: string,
    kind: ReactionKind,
    actor: ActorContext
  ): Reaction {
    const actorId = this.requireUser(actor);
    const existing = this.data.reactions.find(
      (r) =>
        r.user_id === actorId &&
        r.passage_id === passageId &&
        r.kind === kind &&
        r.deleted_at === null
    );
    if (existing) return existing;
    const now = nowIso();
    const reaction: Reaction = {
      id: generateUuidV7(),
      user_id: actorId,
      passage_id: passageId,
      kind,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.reactions.push(reaction);
    this.persist();
    return reaction;
  }

  deleteReaction(
    passageId: string,
    kind: ReactionKind,
    actor: ActorContext
  ): void {
    const actorId = this.requireUser(actor);
    const existing = this.data.reactions.find(
      (r) =>
        r.user_id === actorId &&
        r.passage_id === passageId &&
        r.kind === kind &&
        r.deleted_at === null
    );
    if (existing) {
      existing.deleted_at = nowIso();
      existing.updated_at = existing.deleted_at;
      this.persist();
    }
  }

  listPassageReactions(passageId: string): Reaction[] {
    return this.data.reactions.filter(
      (r) => r.passage_id === passageId && r.deleted_at === null
    );
  }

  putFollow(
    targetType: FollowTargetType,
    targetId: string,
    actor: ActorContext
  ): Follow {
    const actorId = this.requireUser(actor);
    const existing = this.data.follows.find(
      (f) =>
        f.user_id === actorId &&
        f.target_type === targetType &&
        f.target_id === targetId
    );
    if (existing) return existing;
    const follow: Follow = {
      user_id: actorId,
      target_type: targetType,
      target_id: targetId,
      created_at: nowIso(),
    };
    this.data.follows.push(follow);
    this.persist();
    return follow;
  }

  deleteFollow(
    targetType: FollowTargetType,
    targetId: string,
    actor: ActorContext
  ): void {
    const actorId = this.requireUser(actor);
    this.data.follows = this.data.follows.filter(
      (f) =>
        !(
          f.user_id === actorId &&
          f.target_type === targetType &&
          f.target_id === targetId
        )
    );
    this.persist();
  }

  listNotifications(actor: ActorContext): Notification[] {
    const actorId = this.requireUser(actor);
    return this.data.notifications
      .filter((n) => n.user_id === actorId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  markNotificationsRead(
    input: { notification_ids?: string[]; all?: boolean },
    actor: ActorContext
  ): number {
    const actorId = this.requireUser(actor);
    const now = nowIso();
    const idSet = input.notification_ids ? new Set(input.notification_ids) : null;
    let count = 0;
    for (const n of this.data.notifications) {
      if (n.user_id !== actorId || n.read_at !== null) continue;
      if (input.all || (idSet && idSet.has(n.id))) {
        n.read_at = now;
        count += 1;
      }
    }
    this.persist();
    return count;
  }

  createReport(
    input: {
      target_type: string;
      target_id: string;
      reason: ReportReason;
      details?: string;
    },
    actor: ActorContext
  ): Report {
    const actorId = this.requireUser(actor);
    const now = nowIso();
    const report: Report = {
      id: generateUuidV7(),
      reporter_id: actorId,
      target_type: input.target_type,
      target_id: input.target_id,
      reason: input.reason,
      details: input.details ?? "",
      status: "open",
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    this.data.reports.push(report);
    this.recordAudit(actorId, "report.create", "report", report.id, {
      reason: report.reason,
    });
    this.persist();
    return report;
  }

  getPronunciations(spaceId: string): PronunciationOverride[] {
    return this.data.pronunciation_overrides.filter(
      (p) => p.space_id === spaceId && p.deleted_at === null
    );
  }

  upsertPronunciations(
    spaceId: string,
    overrides: Array<{ term: string; phonetic: string }>,
    actor: ActorContext
  ): PronunciationOverride[] {
    const actorId = this.requireSpaceMembership(spaceId, actor);
    const now = nowIso();
    for (const item of overrides) {
      const existing = this.data.pronunciation_overrides.find(
        (p) =>
          p.space_id === spaceId &&
          p.term.toLowerCase() === item.term.toLowerCase() &&
          p.deleted_at === null
      );
      if (existing) {
        existing.phonetic = item.phonetic;
        existing.updated_at = now;
      } else {
        this.data.pronunciation_overrides.push({
          id: generateUuidV7(),
          space_id: spaceId,
          term: item.term,
          phonetic: item.phonetic,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        });
      }
    }
    this.recordAudit(actorId, "pronunciations.upsert", "space", spaceId, {
      count: overrides.length,
    });
    this.persist();
    return this.getPronunciations(spaceId);
  }

  getGeneratedAudio(id: string): GeneratedAudio | null {
    return (
      this.data.generated_audio.find(
        (a) => a.id === id && a.deleted_at === null
      ) ?? null
    );
  }

  findCachedAudio(
    targetType: AudioTargetType,
    targetId: string,
    versionHash: string,
    voiceSet: string
  ): GeneratedAudio | null {
    return (
      this.data.generated_audio.find(
        (a) =>
          a.target_type === targetType &&
          a.target_id === targetId &&
          a.version_hash === versionHash &&
          a.voice_set === voiceSet &&
          a.deleted_at === null
      ) ?? null
    );
  }

  saveGeneratedAudio(
    audio: GeneratedAudio,
    spaceId: string,
    isNewGeneration: boolean
  ): GeneratedAudio {
    if (isNewGeneration) {
      const space = this.getSpaceById(spaceId);
      if (space) {
        const cap = PLAN_LIMITS[space.plan].dailyNewAudioGenerations;
        if (cap !== null) {
          const todayPrefix = nowIso().slice(0, 10);
          const todayCount = this.data.usage_events
            .filter(
              (u) =>
                u.space_id === spaceId &&
                u.kind === "audio.generate" &&
                u.created_at.startsWith(todayPrefix)
            )
            .reduce((sum, u) => sum + u.amount, 0);
          if (todayCount >= cap) {
            throw new RepositoryError(
              "AUDIO_DAILY_CAP",
              `Daily new synthetic audio generation limit (${cap}/day) reached for ${space.plan} plan. Cached audio remains unlimited.`,
              429
            );
          }
        }
        this.recordUsage(spaceId, "audio.generate", 1);
      }
    }
    this.data.generated_audio.push(audio);
    this.persist();
    return audio;
  }

  createExportJob(
    spaceId: string,
    format: "json" | "markdown",
    actor: ActorContext
  ): ExportJob {
    const actorId = this.requireSpaceMembership(spaceId, actor);
    const now = nowIso();
    const id = generateUuidV7();
    const job: ExportJob = {
      id,
      space_id: spaceId,
      requested_by: actorId,
      format,
      status: "ready",
      download_url: `/v1/export/${id}`,
      created_at: now,
      updated_at: now,
    };
    this.data.export_jobs.push(job);
    this.recordAudit(actorId, "export.create", "export_job", id, { format });
    this.persist();
    return job;
  }

  getExportJob(id: string, actor: ActorContext): ExportJob | null {
    const job = this.data.export_jobs.find((j) => j.id === id);
    if (!job) return null;
    if (!this.isSpaceMember(job.space_id, actor.userId)) return null;
    return job;
  }

  getSearchDocuments(): SearchDocument[] {
    return this.data.search_documents;
  }
}

/**
 * Atomic JSON file-backed repository for zero-setup local dev & Playwright E2E
 * without requiring Docker or a live Postgres server.
 */
export class FileBackedRepository extends InMemoryRepository {
  private readonly filePath: string;

  constructor(filePath: string, seedFactory?: () => DatabaseSnapshot) {
    let initial: Partial<DatabaseSnapshot> | undefined;
    if (existsSync(filePath)) {
      const raw = readFileSync(filePath, "utf8");
      initial = JSON.parse(raw) as DatabaseSnapshot;
    } else if (seedFactory) {
      initial = seedFactory();
    }
    super(initial);
    this.filePath = filePath;
    if (!existsSync(filePath)) {
      this.flush();
    }
  }

  protected override persist(): void {
    this.flush();
  }

  override flush(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2), "utf8");
    renameSync(tmp, this.filePath);
  }
}

export function createInMemoryRepository(
  snapshot?: Partial<DatabaseSnapshot>
): InMemoryRepository {
  return new InMemoryRepository(snapshot);
}

export function createFileBackedRepository(
  filePath: string,
  seedFactory?: () => DatabaseSnapshot
): FileBackedRepository {
  return new FileBackedRepository(filePath, seedFactory);
}
