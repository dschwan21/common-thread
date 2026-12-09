import {
  ENTRY_KINDS,
  SUBJECT_COLOR_TOKENS,
  databaseSnapshotSchema,
  deterministicUuidV7,
  type DatabaseSnapshot,
  type Entry,
  type EntryVersion,
  type Hub,
  type Link,
  type Subject,
  type Thread,
  type ThreadSubject,
} from "@common-thread/schema";

export interface StressHubResult {
  snapshot: DatabaseSnapshot;
  rootHubId: string;
  spaceId: string;
  nodeCount: number;
  breakdown: {
    subjects: number;
    childHubs: number;
    threads: number;
    entries: number;
    crossLinks: number;
  };
}

/**
 * Deterministic 300-node stress hub generator (Acceptance Test A4: 300 nodes at 60fps).
 * Produces a valid DatabaseSnapshot with `nodeCount` total graph nodes
 * (subjects + child hub portals + threads) plus linked entries and cross-thread compare links.
 */
export function generateStressHub(nodeCount: number = 300): StressHubResult {
  const clampedCount = Math.max(12, Math.floor(nodeCount));
  const baseTs = Date.UTC(2025, 2, 1, 0, 0, 0);
  const created = "2025-03-01T00:00:00.000Z";
  const makeId = (label: string, idx: number) =>
    deterministicUuidV7(`stress:${clampedCount}:${label}:${idx}`, baseTs + idx);

  // Mulberry32 deterministic PRNG
  let state = 0x12345678 ^ clampedCount;
  const rand = (): number => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const userId = makeId("user", 0);
  const spaceId = makeId("space", 1);
  const rootHubId = makeId("hub-root", 2);

  const subjectCount = SUBJECT_COLOR_TOKENS.length; // 6 subjects
  const childHubCount = Math.min(8, Math.max(2, Math.floor(clampedCount * 0.03)));
  const threadCount = clampedCount - subjectCount - childHubCount;

  const hubs: Hub[] = [
    {
      id: rootHubId,
      space_id: spaceId,
      parent_hub_id: null,
      title: `Stress Benchmark Hub (${clampedCount} nodes)`,
      summary: `Deterministic ${clampedCount}-node graph benchmark fixture for Acceptance Test A4.`,
      visibility: "public",
      layout_default: "radial",
      position: { x: 0, y: 0, zoom: 0.75 },
      comment_policy: "off",
      suggested_questions: [],
      created_at: created,
      updated_at: created,
      deleted_at: null,
    },
  ];

  for (let i = 0; i < childHubCount; i++) {
    hubs.push({
      id: makeId("child-hub", i),
      space_id: spaceId,
      parent_hub_id: rootHubId,
      title: `Sub-Hub Portal ${i + 1}`,
      summary: `Nested portal node ${i + 1} for stress benchmark.`,
      visibility: "public",
      layout_default: "radial",
      position: { x: 0, y: 0 },
      comment_policy: "off",
      suggested_questions: [],
      created_at: created,
      updated_at: created,
      deleted_at: null,
    });
  }

  const subjects: Subject[] = SUBJECT_COLOR_TOKENS.map((token, idx) => ({
    id: makeId("subject", idx),
    hub_id: rootHubId,
    title: `Subject ${idx + 1} (${token.replace("subject-", "")})`,
    color_token: token,
    order: idx,
    created_at: created,
    updated_at: created,
    deleted_at: null,
  }));

  const threads: Thread[] = [];
  const threadSubjects: ThreadSubject[] = [];
  const entries: Entry[] = [];
  const entryVersions: EntryVersion[] = [];
  const links: Link[] = [];

  for (let i = 0; i < threadCount; i++) {
    const threadId = makeId("thread", i);
    const primaryIdx = i % subjectCount;
    const primarySubject = subjects[primaryIdx]!;

    threads.push({
      id: threadId,
      hub_id: rootHubId,
      title: `Policy Record Thread #${i + 1}`,
      summary: `Primary-source thread #${i + 1} in benchmark hub.`,
      layout_default: i % 3 === 0 ? "line" : i % 3 === 1 ? "reader" : "sources",
      entry_order: "source_date",
      visibility: "public",
      status: "published",
      created_at: created,
      updated_at: created,
      deleted_at: null,
    });

    threadSubjects.push({
      thread_id: threadId,
      subject_id: primarySubject.id,
      is_primary: true,
      created_at: created,
    });

    // ~22% of threads span 2 subjects to stress multi-subject positioning
    if (rand() < 0.22) {
      const secondaryIdx = (primaryIdx + 1 + Math.floor(rand() * (subjectCount - 1))) % subjectCount;
      threadSubjects.push({
        thread_id: threadId,
        subject_id: subjects[secondaryIdx]!.id,
        is_primary: false,
        created_at: created,
      });
    }

    const entryId = makeId("entry", i);
    const versionId = makeId("version", i);
    const kind = ENTRY_KINDS[i % ENTRY_KINDS.length]!;
    const year = 2019 + (i % 6);
    const month = String(1 + (i % 12)).padStart(2, "0");
    const day = String(1 + (i % 28)).padStart(2, "0");
    const isoDate = `${year}-${month}-${day}`;

    entries.push({
      id: entryId,
      space_id: spaceId,
      thread_id: threadId,
      section_id: null,
      kind,
      title: `Primary Source #${i + 1} (${kind})`,
      source_name: `Public Archive #${(i % 15) + 1}`,
      source_url: `https://archive.example.org/record/${i + 1}`,
      source_date: isoDate,
      event_date: isoDate,
      added_at: created,
      current_version_id: versionId,
      position_in_thread: 0,
      is_key_moment: i % 5 === 0,
      content_rights: "public_record",
      withdrawn_at: null,
      created_at: created,
      updated_at: created,
      deleted_at: null,
    });

    entryVersions.push({
      id: versionId,
      entry_id: entryId,
      version_no: 1,
      body: `Verified primary-source record #${i + 1} recorded on ${isoDate} for stress benchmark thread ${i + 1}.`,
      context_before: null,
      context_after: null,
      transcript: null,
      quote_summary: `Benchmark record #${i + 1}.`,
      edited_by: userId,
      edit_note: "Generated stress fixture.",
      created_at: created,
    });
  }

  // Add deterministic cross-thread compare links (~18% of threads)
  const linkCount = Math.floor(threadCount * 0.18);
  for (let i = 0; i < linkCount; i++) {
    const fromIdx = i;
    const toIdx = (i + 1 + Math.floor(rand() * (threadCount - 1))) % threadCount;
    if (fromIdx === toIdx) continue;
    links.push({
      id: makeId("link", i),
      from_ref_type: "entry",
      from_ref_id: entries[fromIdx]!.id,
      to_ref_type: "entry",
      to_ref_id: entries[toIdx]!.id,
      label: `Cross-reference #${i + 1}`,
      created_by: userId,
      created_at: created,
      updated_at: created,
      deleted_at: null,
    });
  }

  const snapshot = databaseSnapshotSchema.parse({
    users: [
      {
        id: userId,
        email: "benchmark@civicrecord.org",
        handle: "benchmark",
        display_name: "Benchmark Runner",
        avatar_url: null,
        bio: null,
        created_at: created,
        updated_at: created,
        deleted_at: null,
      },
    ],
    spaces: [
      {
        id: spaceId,
        owner_id: userId,
        handle: "stress-bench",
        name: "Stress Benchmark Space",
        kind: "org",
        plan: "organization",
        created_at: created,
        updated_at: created,
        deleted_at: null,
      },
    ],
    space_members: [
      {
        space_id: spaceId,
        user_id: userId,
        role: "owner",
        created_at: created,
        updated_at: created,
        deleted_at: null,
      },
    ],
    hubs,
    subjects,
    threads,
    thread_subjects: threadSubjects,
    entries,
    entry_versions: entryVersions,
    links,
  });

  return {
    snapshot,
    rootHubId,
    spaceId,
    nodeCount: subjectCount + childHubCount + threadCount,
    breakdown: {
      subjects: subjectCount,
      childHubs: childHubCount,
      threads: threadCount,
      entries: entries.length,
      crossLinks: links.length,
    },
  };
}
