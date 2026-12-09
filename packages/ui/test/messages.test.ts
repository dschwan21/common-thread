import { describe, expect, it } from "vitest";
import { ENTRY_KINDS, SUBJECT_COLOR_TOKENS } from "@common-thread/schema";
import { MESSAGES, formatMessage } from "../src/messages.js";

function collectStringLeaves(
  obj: unknown,
  path: string[] = [],
): Array<{ key: string; value: string }> {
  if (typeof obj === "string") {
    return [{ key: path.join("."), value: obj }];
  }
  if (obj && typeof obj === "object") {
    const out: Array<{ key: string; value: string }> = [];
    for (const [k, v] of Object.entries(obj)) {
      out.push(...collectStringLeaves(v, [...path, k]));
    }
    return out;
  }
  return [];
}

describe("Centralized Message Catalog", () => {
  it("contains only non-empty, trimmed user-facing strings", () => {
    const leaves = collectStringLeaves(MESSAGES);
    expect(leaves.length).toBeGreaterThan(60);

    for (const leaf of leaves) {
      expect(leaf.value.trim().length, `Empty catalog string at ${leaf.key}`).toBeGreaterThan(0);
      expect(leaf.value, `Leading/trailing whitespace at ${leaf.key}`).toBe(leaf.value.trim());
    }
  });

  it("covers all 8 EntryKind values and all 6 SubjectColorToken values", () => {
    for (const kind of ENTRY_KINDS) {
      expect(MESSAGES.entryKinds[kind]).toBeDefined();
      expect(MESSAGES.entryKinds[kind].label.length).toBeGreaterThan(0);
      expect(MESSAGES.entryKinds[kind].description.length).toBeGreaterThan(0);
    }

    for (const token of SUBJECT_COLOR_TOKENS) {
      expect(MESSAGES.subjects[token]).toBeDefined();
      expect(MESSAGES.subjects[token].length).toBeGreaterThan(0);
    }
  });

  it("includes exact required v1 specification copy", () => {
    expect(MESSAGES.search.noMatchTitle).toBe("Nothing in this record mentions it");
    expect(MESSAGES.search.relatedFallbackLabel).toBe("related, no matching words");
    expect(MESSAGES.search.commentaryLabel).toBe("commentary");
    expect(MESSAGES.search.suggestedLabel).toBe("suggested");
    expect(MESSAGES.search.disagreementMarker).toBe("These two may disagree");
    expect(MESSAGES.responses.replyFlagTitle).toBe("Author's reply");
    expect(MESSAGES.responses.authorNotifiedOn).toBe("Author notified on {date}");
    expect(MESSAGES.history.sourceWithdrawn).toBe("Source withdrawn");
    expect(MESSAGES.studio.v2SlotTitle).toBe("v2 Cited Briefings");
  });

  it("formats message templates cleanly while preserving unknown placeholders", () => {
    expect(
      formatMessage(MESSAGES.responses.authorNotifiedOn, { date: "Oct 18, 2024" }),
    ).toBe("Author notified on Oct 18, 2024");

    expect(
      formatMessage(MESSAGES.search.noMatchStats, {
        threads: 10,
        entries: 19,
        notes: 4,
      }),
    ).toBe("Searched 10 threads, 19 entries, and 4 notes.");

    expect(formatMessage("Hello {missing}", {})).toBe("Hello {missing}");
  });
});
