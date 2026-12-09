import { describe, expect, it } from "vitest";
import {
  createInMemoryRepository,
  databaseSnapshotSchema,
  ENTRY_KINDS,
} from "@common-thread/schema";
import { createSeededDataset, generateStressHub, SEED_IDS } from "../src/index.js";

describe("@common-thread/fixtures", () => {
  it("produces a schema-valid Housing policy dataset with all required entities & invariants", () => {
    const dataset = createSeededDataset();
    expect(() => databaseSnapshotSchema.parse(dataset)).not.toThrow();

    // 4 Subjects in Housing policy hub
    const housingSubjects = dataset.subjects.filter(
      (s) => s.hub_id === SEED_IDS.hubs.housingPolicy
    );
    expect(housingSubjects).toHaveLength(4);
    expect(housingSubjects.map((s) => s.title)).toEqual([
      "Sen. Calloway",
      "Rent control",
      "Tenant law",
      "Zoning",
    ]);

    // Child hub Municipal Zoning Reform linked to Housing policy
    const childHub = dataset.hubs.find(
      (h) => h.id === SEED_IDS.hubs.municipalZoningReform
    );
    expect(childHub?.parent_hub_id).toBe(SEED_IDS.hubs.housingPolicy);

    // Multi-subject thread: Rent-pricing software in Sen. Calloway + Rent control
    const rpsSubjects = dataset.thread_subjects.filter(
      (ts) => ts.thread_id === SEED_IDS.threads.rentPricingSoftware
    );
    expect(rpsSubjects).toHaveLength(2);
    expect(rpsSubjects.find((s) => s.is_primary)?.subject_id).toBe(
      SEED_IDS.subjects.senCalloway
    );

    // Covers all 8 entry kinds
    const presentKinds = new Set(dataset.entries.map((e) => e.kind));
    for (const kind of ENTRY_KINDS) {
      expect(presentKinds.has(kind)).toBe(true);
    }

    // 2021-03-14 to 2024-10-14 = 3 yrs, 7 mos pair
    const e2021 = dataset.entries.find(
      (e) => e.id === SEED_IDS.entries.calloway2021Interview
    );
    const e2024 = dataset.entries.find(
      (e) => e.id === SEED_IDS.entries.calloway2024ForumVideo
    );
    expect(e2021?.source_date).toBe("2021-03-14");
    expect(e2024?.source_date).toBe("2024-10-14");

    // Edited entry with 2 immutable versions and edit note
    const voteVersions = dataset.entry_versions.filter(
      (v) => v.entry_id === SEED_IDS.entries.calloway2022VoteRecord
    );
    expect(voteVersions).toHaveLength(2);
    expect(voteVersions[1]?.edit_note).toContain("8-3");

    // Roadmap thread has 3 phases
    const roadmapSections = dataset.thread_sections.filter(
      (s) => s.thread_id === SEED_IDS.threads.rentControlRoadmap
    );
    expect(roadmapSections).toHaveLength(3);
    expect(roadmapSections.every((s) => s.kind === "phase")).toBe(true);
  });

  it("enforces L1 draft thread visibility and FIX #3 response ordering + reply flags via repository", () => {
    const repo = createInMemoryRepository(createSeededDataset());

    // Member sees draft thread; non-member & anonymous do NOT
    const mayaGraph = repo.getHubGraph(SEED_IDS.hubs.housingPolicy, {
      userId: SEED_IDS.users.mayaChen,
    });
    const anonGraph = repo.getHubGraph(SEED_IDS.hubs.housingPolicy, {
      userId: null,
    });
    expect(
      mayaGraph?.threads.some(
        (t) => t.thread.id === SEED_IDS.threads.draftFoiaFollowUp
      )
    ).toBe(true);
    expect(
      anonGraph?.threads.some(
        (t) => t.thread.id === SEED_IDS.threads.draftFoiaFollowUp
      )
    ).toBe(false);
    expect(
      anonGraph?.child_hubs.some(
        (c) => c.hub.id === SEED_IDS.hubs.municipalZoningReform
      )
    ).toBe(true);

    // Responses sort Elena (has_sources: true, answered Reply Flag) before Sam (has_sources: false, notified)
    const responses = repo.listPassageResponses(
      SEED_IDS.passages.calloway2024Quote,
      { userId: null }
    );
    expect(responses).toHaveLength(2);
    expect(responses[0]?.response.id).toBe(SEED_IDS.responses.elenaOnCalloway2024);
    expect(responses[0]?.reply_flag?.state).toBe("answered");
    expect(responses[1]?.response.id).toBe(SEED_IDS.responses.samOnCalloway2024);
    expect(responses[1]?.reply_flag?.state).toBe("notified");
  });

  it("generates a deterministic 300-node stress hub (Acceptance Test A4)", () => {
    const a = generateStressHub(300);
    const b = generateStressHub(300);

    expect(a.nodeCount).toBe(300);
    expect(a.rootHubId).toBe(b.rootHubId);
    expect(a.breakdown.subjects).toBe(6);
    expect(a.breakdown.childHubs).toBeGreaterThanOrEqual(2);
    expect(
      a.breakdown.subjects + a.breakdown.childHubs + a.breakdown.threads
    ).toBe(300);
    expect(a.snapshot.threads.length).toBe(b.snapshot.threads.length);
    expect(a.snapshot.threads[0]?.id).toBe(b.snapshot.threads[0]?.id);
  });
});
