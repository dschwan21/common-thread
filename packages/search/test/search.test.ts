import { describe, expect, it } from "vitest";
import { createInMemoryRepository } from "@common-thread/schema";
import { createSeededDataset, SEED_IDS } from "@common-thread/fixtures";
import {
  buildSearchDocumentsForEntry,
  computeHighlightSpans,
  detectDisagreements,
  detectSearchMode,
  generateSuggestedQuestions,
  normalizeQuery,
  searchRecords,
  suggestDisagreementLinksForThread,
} from "../src/index.js";

function makeRepo() {
  return createInMemoryRepository(createSeededDataset());
}

describe("@common-thread/search", () => {
  describe("query normalization & mode auto-detection (Section 7)", () => {
    it("detects topic_scan for short phrases without question words or ?", () => {
      expect(detectSearchMode("rent-pricing software")).toBe("topic_scan");
      expect(detectSearchMode("Sen. Calloway")).toBe("topic_scan");
      expect(detectSearchMode("zoning ballot")).toBe("topic_scan");
    });

    it("detects question mode for ?, question words, or full sentences (> 4 words)", () => {
      expect(detectSearchMode("rent-pricing software?")).toBe("question");
      expect(detectSearchMode("Did Calloway oppose software")).toBe("question");
      expect(detectSearchMode("How did Sen. Calloway's stance shift?")).toBe("question");
      expect(
        detectSearchMode("Calloway position on algorithmic rent pricing software")
      ).toBe("question");
    });

    it("normalizes hyphenated terms and extracts years", () => {
      const n = normalizeQuery("Did Sen. Calloway's rent-pricing stance change in 2024?");
      expect(n.hasQuestionMark).toBe(true);
      expect(n.hasQuestionWord).toBe(true);
      expect(n.years).toEqual(["2024"]);
      expect(n.expandedTerms).toContain("rent-pricing");
      expect(n.expandedTerms).toContain("pricing");
      expect(n.expandedTerms).toContain("calloway");
    });
  });

  describe("Acceptance Test D1: Topic Scan", () => {
    it("returns matching threads & subjects with entry/passage counts and top 3 passage IDs", () => {
      const repo = makeRepo();
      const res = searchRecords(repo, { userId: null }, {
        query: "rent-pricing software",
        scope: { hubId: SEED_IDS.hubs.housingPolicy },
        mode: "auto",
      });

      expect(res.detectedMode).toBe("topic_scan");
      expect(res.matched).toBe(true);
      expect(res.topicScan).toBeDefined();

      const rpsThread = res.topicScan!.threads.find(
        (t) => t.threadId === SEED_IDS.threads.rentPricingSoftware
      );
      expect(rpsThread).toBeDefined();
      expect(rpsThread!.entryCount).toBeGreaterThanOrEqual(2);
      expect(rpsThread!.topPassageIds.length).toBeGreaterThanOrEqual(2);
      expect(rpsThread!.topPassageIds.length).toBeLessThanOrEqual(3);
      expect(
        res.topicScan!.matchCountByThreadId[SEED_IDS.threads.rentPricingSoftware]
      ).toBeGreaterThan(0);

      const subjectIds = res.topicScan!.subjects.map((s) => s.subjectId);
      expect(subjectIds).toContain(SEED_IDS.subjects.senCalloway);
      expect(subjectIds).toContain(SEED_IDS.subjects.rentControl);
    });
  });

  describe("Acceptance Test D2: Question Mode & Disagreement Classifier", () => {
    it("returns top <= 8 grounded hits ordered oldest first with exact highlight offsets and detects Calloway reversal", () => {
      const repo = makeRepo();
      const res = searchRecords(repo, { userId: null }, {
        query: "How did Sen. Calloway's position on rent-pricing software change between 2021 and 2024?",
        scope: { hubId: SEED_IDS.hubs.housingPolicy },
        mode: "auto",
      });

      expect(res.detectedMode).toBe("question");
      expect(res.mode_used).toBe("question");
      expect(res.matched).toBe(true);
      expect(res.questionResults).toBeDefined();

      const items = res.questionResults!.items;
      expect(items.length).toBeGreaterThanOrEqual(2);
      expect(items.length).toBeLessThanOrEqual(8);

      // Verify oldest-first ordering
      const dated = items
        .map((h) => h.sourceDate)
        .filter((d): d is string => d !== null);
      for (let i = 1; i < dated.length; i++) {
        expect(dated[i - 1]! <= dated[i]!).toBe(true);
      }

      // Verify exact highlight offsets match verbatim text (Principle 1: never invents text)
      for (const hit of items) {
        for (const span of hit.highlightSpans) {
          expect(span.start).toBeGreaterThanOrEqual(0);
          expect(span.end).toBeLessThanOrEqual(hit.text.length);
          expect(hit.text.slice(span.start, span.end)).toBe(span.term);
        }
      }

      // Verify candidate disagreement classifier catches 2021 vs 2024 reversal
      expect(res.disagreements.length).toBeGreaterThanOrEqual(1);
      const reversal = res.disagreements[0]!;
      expect(reversal.label).toBe("These two may disagree");
      expect(reversal.confidence).toBeGreaterThanOrEqual(0.62);
      expect(reversal.olderDate).toBe("2021-03-14");
      expect(reversal.newerDate).toBe("2024-10-14");
      expect(reversal.threadId).toBe(SEED_IDS.threads.rentPricingSoftware);
    });

    it("suggestDisagreementLinksForThread works for GET /v1/links/suggestions and avoids false positives", () => {
      const repo = makeRepo();
      const suggestions = suggestDisagreementLinksForThread(
        repo,
        SEED_IDS.threads.rentPricingSoftware,
        { userId: null }
      );
      expect(suggestions.length).toBeGreaterThanOrEqual(1);
      expect(suggestions[0]!.label).toBe("These two may disagree");

      // Two agreeing passages should NOT emit a disagreement candidate
      const agreeing = detectDisagreements([
        {
          refType: "passage",
          refId: "p-1",
          entryId: "e-1",
          threadId: "t-1",
          title: "Statement A",
          text: "Algorithmic rent-pricing software is price-fixing and our committee must ban automated cartels.",
          sourceDate: "2021-03-14",
        },
        {
          refType: "passage",
          refId: "p-2",
          entryId: "e-2",
          threadId: "t-1",
          title: "Statement B",
          text: "We must prohibit algorithmic rent-pricing software because automated cartels squeeze renters.",
          sourceDate: "2024-10-14",
        },
      ]);
      expect(agreeing).toHaveLength(0);
    });
  });

  describe("Acceptance Test D3: No Match Handling", () => {
    it("returns matched: false, exact message, searched counts, and up to 3 related threads", () => {
      const repo = makeRepo();
      const res = searchRecords(repo, { userId: null }, {
        query: "quantum submarine photosynthesis",
        scope: { hubId: SEED_IDS.hubs.housingPolicy },
      });

      expect(res.matched).toBe(false);
      expect(res.hits).toHaveLength(0);
      expect(res.noMatch).toBeDefined();
      expect(res.noMatch!.message).toBe("Nothing in this record mentions it");
      expect(res.noMatch!.threadsSearched).toBeGreaterThan(0);
      expect(res.noMatch!.entriesSearched).toBeGreaterThan(0);
      expect(res.noMatch!.relatedThreads.length).toBeGreaterThan(0);
      expect(res.noMatch!.relatedThreads.length).toBeLessThanOrEqual(3);
      for (const rel of res.noMatch!.relatedThreads) {
        expect(rel.label).toBe("related, no matching words");
        // Never leak draft thread in related fallback for anonymous users
        expect(rel.threadId).not.toBe(SEED_IDS.threads.draftFoiaFollowUp);
      }
    });
  });

  describe("Acceptance Test D4 / L1: Scope & Draft Visibility RLS", () => {
    it("never returns draft content to anonymous users or non-members", () => {
      const repo = makeRepo();

      for (const actor of [
        { userId: null },
        { userId: SEED_IDS.users.elenaVance },
        { userId: SEED_IDS.users.samRivera },
      ]) {
        const res = searchRecords(repo, actor, {
          query: "FOIA",
          scope: { hubId: SEED_IDS.hubs.housingPolicy },
        });
        expect(res.matched).toBe(false);
        expect(res.hits).toHaveLength(0);
        expect(res.noMatch?.message).toBe("Nothing in this record mentions it");
      }
    });

    it("returns draft content to civic-record space members", () => {
      const repo = makeRepo();
      const res = searchRecords(repo, { userId: SEED_IDS.users.mayaChen }, {
        query: "FOIA",
        scope: { hubId: SEED_IDS.hubs.housingPolicy },
      });

      expect(res.matched).toBe(true);
      expect(
        res.hits.some((h) => h.thread_id === SEED_IDS.threads.draftFoiaFollowUp)
      ).toBe(true);
    });
  });

  describe("Include Author Notes toggle & separation", () => {
    it("returns notes labeled commentary in separate rows when enabled, and excludes them when disabled", () => {
      const repo = makeRepo();

      const withNotes = searchRecords(repo, { userId: null }, {
        query: "What did Maya note about the rhetorical mirror in Calloway's 2024 shift?",
        scope: { hubId: SEED_IDS.hubs.housingPolicy },
        includeNotes: true,
      });
      const noteHits = withNotes.questionResults!.items.filter(
        (h) => h.refType === "note"
      );
      expect(noteHits.length).toBeGreaterThanOrEqual(1);
      for (const nh of noteHits) {
        expect(nh.voice).toBe("author");
        expect(nh.label).toBe("commentary");
      }

      const withoutNotes = searchRecords(repo, { userId: null }, {
        query: "What did Maya note about the rhetorical mirror in Calloway's 2024 shift?",
        scope: { hubId: SEED_IDS.hubs.housingPolicy },
        includeNotes: false,
      });
      expect(withoutNotes.searchedCounts.notesSearched).toBe(0);
      expect(
        (withoutNotes.questionResults?.items ?? []).every(
          (h) => h.refType !== "note"
        )
      ).toBe(true);
    });
  });

  describe("Suggested Questions & Index Builder", () => {
    it("generates 3 publish-time suggested questions per hub labeled suggested", () => {
      const repo = makeRepo();
      const questions = generateSuggestedQuestions(
        repo,
        SEED_IDS.hubs.housingPolicy,
        { userId: null },
        3
      );
      expect(questions).toHaveLength(3);
      for (const q of questions) {
        expect(q.label).toBe("suggested");
        expect(q.question.endsWith("?")).toBe(true);
        expect(q.target_ref_id).toBeTruthy();
      }
    });

    it("computes highlight spans accurately and builds SearchDocuments for an entry", () => {
      const spans = computeHighlightSpans(
        "Algorithmic rent-pricing software is price-fixing.",
        ["rent-pricing", "price-fixing"]
      );
      expect(spans).toHaveLength(2);
      expect(spans[0]!.term).toBe("rent-pricing");
      expect(spans[1]!.term).toBe("price-fixing");

      const repo = makeRepo();
      const docs = buildSearchDocumentsForEntry(
        repo,
        SEED_IDS.entries.calloway2024ForumVideo
      );
      expect(docs.length).toBeGreaterThanOrEqual(3); // entry + passage + entry note
      expect(docs.every((d) => Array.isArray(d.embedding) && d.embedding.length === 256)).toBe(
        true
      );
    });
  });
});
