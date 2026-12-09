import { describe, expect, it } from "vitest";
import {
  createInMemoryRepository,
  deterministicUuidV7,
  generateUuidV7,
  hubSchema,
  isUuidV7,
  RepositoryError,
  validateContentRightsExcerpt,
} from "../src/index.js";

describe("@common-thread/schema", () => {
  it("generates monotonic RFC 9562 UUIDv7 values", () => {
    const a = generateUuidV7();
    const b = generateUuidV7();
    expect(isUuidV7(a)).toBe(true);
    expect(isUuidV7(b)).toBe(true);
    expect(a < b).toBe(true);

    const d1 = deterministicUuidV7("housing-policy-hub");
    const d2 = deterministicUuidV7("housing-policy-hub");
    expect(d1).toBe(d2);
    expect(isUuidV7(d1)).toBe(true);
  });

  it("enforces fair-use limits for third_party_excerpt (FIX #2)", () => {
    const ok = validateContentRightsExcerpt({
      content_rights: "third_party_excerpt",
      body: "A concise quoted excerpt from an article.",
      context_before: "Preceding context.",
      context_after: "Following context.",
      source_url: "https://example.org/article",
    });
    expect(ok.valid).toBe(true);

    const missingUrl = validateContentRightsExcerpt({
      content_rights: "third_party_excerpt",
      body: "Quoted text",
      source_url: null,
    });
    expect(missingUrl.valid).toBe(false);

    const tooLong = validateContentRightsExcerpt({
      content_rights: "third_party_excerpt",
      body: "x".repeat(1600),
      source_url: "https://example.org/article",
    });
    expect(tooLong.valid).toBe(false);

    const ownedLong = validateContentRightsExcerpt({
      content_rights: "public_record",
      body: "x".repeat(5000),
      source_url: null,
    });
    expect(ownedLong.valid).toBe(true);
  });

  it("defaults hub comment_policy to off", () => {
    const now = new Date().toISOString();
    const hub = hubSchema.parse({
      id: generateUuidV7(),
      space_id: generateUuidV7(),
      title: "Test Hub",
      created_at: now,
      updated_at: now,
    });
    expect(hub.comment_policy).toBe("off");
    expect(hub.visibility).toBe("draft");
  });

  it("enforces hub cycle prevention, immutable versions with required edit_note, and RLS visibility", () => {
    const now = new Date().toISOString();
    const ownerId = generateUuidV7();
    const outsiderId = generateUuidV7();
    const spaceId = generateUuidV7();

    const repo = createInMemoryRepository({
      users: [
        {
          id: ownerId,
          email: "owner@example.org",
          handle: "owner",
          display_name: "Owner",
          avatar_url: null,
          bio: null,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        },
        {
          id: outsiderId,
          email: "outsider@example.org",
          handle: "outsider",
          display_name: "Outsider",
          avatar_url: null,
          bio: null,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        },
      ],
      spaces: [
        {
          id: spaceId,
          owner_id: ownerId,
          handle: "test-space",
          name: "Test Space",
          kind: "org",
          plan: "pro",
          created_at: now,
          updated_at: now,
          deleted_at: null,
        },
      ],
      space_members: [
        {
          space_id: spaceId,
          user_id: ownerId,
          role: "owner",
          created_at: now,
          updated_at: now,
          deleted_at: null,
        },
      ],
    });

    const ownerActor = { userId: ownerId };
    const outsiderActor = { userId: outsiderId };

    // Create parent & child hub, then verify cycle rejection
    const parentHub = repo.createHub(
      spaceId,
      { title: "Parent Hub", visibility: "public" },
      ownerActor
    );
    const childHub = repo.createHub(
      spaceId,
      { title: "Child Hub", parent_hub_id: parentHub.id, visibility: "public" },
      ownerActor
    );
    expect(() =>
      repo.updateHub(parentHub.id, { parent_hub_id: childHub.id }, ownerActor)
    ).toThrow(RepositoryError);

    // Draft thread visibility (L1)
    const draftThread = repo.createThread(
      parentHub.id,
      { title: "Secret Draft", visibility: "draft" },
      ownerActor
    );
    expect(repo.getThreadDetail(draftThread.id, ownerActor)).not.toBeNull();
    expect(repo.getThreadDetail(draftThread.id, outsiderActor)).toBeNull();
    expect(repo.getThreadDetail(draftThread.id, { userId: null })).toBeNull();

    // Publish thread & verify immutable versions require edit_note (D1/D2)
    repo.publishThread(draftThread.id, ownerActor);
    const created = repo.createEntry(
      {
        space_id: spaceId,
        thread_id: draftThread.id,
        kind: "record",
        title: "Committee Roll Call",
        source_name: "Senate Clerk",
        content_rights: "public_record",
        body: "Initial tally: 7-4",
      },
      ownerActor
    );
    expect(() =>
      repo.updateEntry(created.entry.id, { body: "Updated tally: 8-3" }, ownerActor)
    ).toThrow(/edit_note/);

    const updated = repo.updateEntry(
      created.entry.id,
      { body: "Updated tally: 8-3", edit_note: "Clerk certified final count" },
      ownerActor
    );
    expect(updated.version?.version_no).toBe(2);
    const versions = repo.listEntryVersions(created.entry.id, ownerActor);
    expect(versions).toHaveLength(2);
    expect(versions[0]?.body).toBe("Initial tally: 7-4");
    expect(versions[1]?.body).toBe("Updated tally: 8-3");
  });

  it("sorts source-backed responses first and supports reusable canonical Reply Flags (FIX #3)", () => {
    const now = new Date().toISOString();
    const authorId = generateUuidV7();
    const resp1UserId = generateUuidV7();
    const resp2UserId = generateUuidV7();
    const authorSpaceId = generateUuidV7();
    const resp1SpaceId = generateUuidV7();
    const resp2SpaceId = generateUuidV7();

    const repo = createInMemoryRepository({
      users: [
        { id: authorId, email: "a@x.org", handle: "author", display_name: "Author", avatar_url: null, bio: null, created_at: now, updated_at: now, deleted_at: null },
        { id: resp1UserId, email: "r1@x.org", handle: "r1", display_name: "Responder 1", avatar_url: null, bio: null, created_at: now, updated_at: now, deleted_at: null },
        { id: resp2UserId, email: "r2@x.org", handle: "r2", display_name: "Responder 2", avatar_url: null, bio: null, created_at: now, updated_at: now, deleted_at: null },
      ],
      spaces: [
        { id: authorSpaceId, owner_id: authorId, handle: "author-space", name: "Author Space", kind: "org", plan: "pro", created_at: now, updated_at: now, deleted_at: null },
        { id: resp1SpaceId, owner_id: resp1UserId, handle: "r1-space", name: "R1 Space", kind: "person", plan: "free", created_at: now, updated_at: now, deleted_at: null },
        { id: resp2SpaceId, owner_id: resp2UserId, handle: "r2-space", name: "R2 Space", kind: "person", plan: "free", created_at: now, updated_at: now, deleted_at: null },
      ],
    });

    const hub = repo.createHub(authorSpaceId, { title: "Hub", visibility: "public" }, { userId: authorId });
    const thread = repo.createThread(hub.id, { title: "Thread", visibility: "public" }, { userId: authorId });
    const { entry } = repo.createEntry(
      {
        space_id: authorSpaceId,
        thread_id: thread.id,
        kind: "interview",
        title: "Interview",
        source_name: "Radio",
        content_rights: "transcript",
        body: "Quoted sentence here.",
      },
      { userId: authorId }
    );
    const passage = repo.createPassage(
      entry.id,
      { start_offset: 0, end_offset: 21, text: "Quoted sentence here." },
      { userId: authorId }
    );

    const unsourced = repo.createResponse(
      passage.id,
      { space_id: resp1SpaceId, body: "I disagree without sources.", has_sources: false },
      { userId: resp1UserId }
    );
    const sourced = repo.createResponse(
      passage.id,
      { space_id: resp2SpaceId, body: "Here is the primary source.", has_sources: true, source_url: "https://example.org/doc" },
      { userId: resp2UserId }
    );

    // Source-backed response must sort first
    const list = repo.listPassageResponses(passage.id, { userId: null });
    expect(list[0]?.response.id).toBe(sourced.response.id);
    expect(list[1]?.response.id).toBe(unsourced.response.id);
    expect(list[0]?.reply_flag?.state).toBe("notified");

    // Reusable canonical reply flag updates both responses at once
    const flag = repo.upsertReplyFlag(
      sourced.response.id,
      {
        body: "Both responses refer to the 2022 amendment; see transcript p. 14.",
        apply_to_response_ids: [unsourced.response.id],
      },
      { userId: authorId }
    );
    expect(flag.canonical_group_id).not.toBeNull();
    expect(flag.state).toBe("answered");

    const updatedUnsourcedFlag = repo.getReplyFlag(unsourced.response.id, { userId: null });
    expect(updatedUnsourcedFlag?.canonical_group_id).toBe(flag.canonical_group_id);
    expect(updatedUnsourcedFlag?.body).toBe(flag.body);
    expect(updatedUnsourcedFlag?.state).toBe("answered");
  });
});
