import { describe, expect, it, vi } from "vitest";
import { createInMemoryRepository, type CompareResponse } from "@common-thread/schema";
import { createSeededDataset, SEED_IDS } from "@common-thread/fixtures";
import {
  AudioChunkCache,
  HttpTtsProvider,
  LocalSyntheticTtsProvider,
  applyPronunciationOverrides,
  buildCompareAudioScript,
  buildEntryAudioScript,
  buildQuestionResultsAudioScript,
  buildResponseAudioScript,
  buildThreadAudioScript,
  formatSpokenDate,
  parseWavHeader,
  synthesizeScriptWithCache,
} from "../src/index.js";

function makeRepo() {
  return createInMemoryRepository(createSeededDataset());
}

describe("@common-thread/audio", () => {
  describe("Pronunciation overrides & spoken dates", () => {
    it("formats ISO dates naturally (Section 8)", () => {
      expect(formatSpokenDate("2024-10-14")).toBe(
        "October fourteenth, twenty twenty-four"
      );
      expect(formatSpokenDate("2021-03-14")).toBe(
        "March fourteenth, twenty twenty-one"
      );
    });

    it("applies space pronunciation overrides case-insensitively", () => {
      const repo = makeRepo();
      const overrides = repo.getPronunciations(SEED_IDS.spaces.civicRecord);
      const out = applyPronunciationOverrides(
        "Sen. Calloway responded to our FOIA request.",
        overrides
      );
      expect(out).toBe("Sen. KAL-oh-way responded to our FOY-uh request.");
    });
  });

  describe("Acceptance Test E1: Multi-voice script rules & playable WAV synthesis", () => {
    it("applies Voice A (source + Quote/End quote + tone cues), Voice B (Note from <name> + date headings), and synthesizes real playable WAV in < 500ms", async () => {
      const repo = makeRepo();
      const detail = repo.getThreadDetail(SEED_IDS.threads.rentPricingSoftware, {
        userId: null,
      })!;
      const overrides = repo.getPronunciations(detail.space.id);
      const script = buildThreadAudioScript(detail, overrides, {
        authorNamesById: { [SEED_IDS.users.mayaChen]: "Maya Chen" },
      });

      // Heading with date & entry kind in Voice B short
      const dateHeading = script.chunks.find(
        (c) =>
          c.voiceProfile === "voice_b_heading" &&
          c.spokenText.includes("October fourteenth, twenty twenty-four")
      );
      expect(dateHeading).toBeDefined();

      // Author note in Voice B introduced as "Note from Maya Chen."
      const authorNote = script.chunks.find(
        (c) => c.voiceProfile === "voice_b_author"
      );
      expect(authorNote).toBeDefined();
      expect(authorNote!.spokenText.startsWith("Note from Maya Chen.")).toBe(true);
      // Pronunciation override applied inside spoken text
      expect(authorNote!.spokenText).toContain("KAL-oh-way");

      // Source quotes in Voice A with toneCue and Quote./End quote.
      const sourceQuotes = script.chunks.filter(
        (c) => c.voiceProfile === "voice_a_source"
      );
      expect(sourceQuotes.length).toBeGreaterThanOrEqual(4);
      for (const q of sourceQuotes) {
        expect(q.voice).toBe("source");
        expect(q.toneCue).toBe("quote_start_end");
        expect(q.spokenText.startsWith("Quote. ")).toBe(true);
        expect(q.spokenText.endsWith(" End quote.")).toBe(true);
      }

      // Synthesize real PCM/WAV and assert latency < 500ms
      const tts = new LocalSyntheticTtsProvider();
      const t0 = performance.now();
      const result = await tts.synthesizeScript(script);
      const elapsedMs = performance.now() - t0;

      expect(elapsedMs).toBeLessThan(500);
      expect(result.mime).toBe("audio/wav");
      expect(result.duration_s).toBeGreaterThan(1);
      expect(result.chunkAudios).toHaveLength(script.chunks.length);

      const header = parseWavHeader(result.audio);
      expect(header).not.toBeNull();
      expect(header!.channels).toBe(1);
      expect(header!.bitsPerSample).toBe(16);
      expect(header!.dataByteLength).toBeGreaterThan(1000);

      // Verify audio contains real audible non-zero PCM signal
      const view = new DataView(
        result.audio.buffer,
        result.audio.byteOffset + 44,
        Math.min(4000, header!.dataByteLength)
      );
      let maxAmp = 0;
      for (let i = 0; i < view.byteLength; i += 2) {
        maxAmp = Math.max(maxAmp, Math.abs(view.getInt16(i, true)));
      }
      expect(maxAmp).toBeGreaterThan(500);
    });

    it("supports entry, compare, response (Voice C reply flag), and question search result scripts", () => {
      const repo = makeRepo();

      // 1. Single entry script
      const entryDetail = repo.getEntry(SEED_IDS.entries.calloway2021Interview, {
        userId: null,
      })!;
      const entryScript = buildEntryAudioScript(entryDetail);
      expect(entryScript.chunks.some((c) => c.voiceProfile === "voice_a_source")).toBe(true);

      // 2. Compare view script (older -> spoken marker -> newer)
      const older = repo.getEntry(SEED_IDS.entries.calloway2021Interview, { userId: null })!;
      const newer = repo.getEntry(SEED_IDS.entries.calloway2024ForumVideo, { userId: null })!;
      const mockCompare: CompareResponse = {
        older: {
          ref_type: "passage",
          ref_id: SEED_IDS.passages.calloway2021Quote,
          entry: older.entry,
          version: older.current_version!,
          passage: older.passages[0]!,
          text: older.passages[0]!.text,
          date: older.entry.source_date,
          thread_id: older.entry.thread_id,
          thread_title: "Rent-pricing software",
        },
        newer: {
          ref_type: "passage",
          ref_id: SEED_IDS.passages.calloway2024Quote,
          entry: newer.entry,
          version: newer.current_version!,
          passage: newer.passages[0]!,
          text: newer.passages[0]!.text,
          date: newer.entry.source_date,
          thread_id: newer.entry.thread_id,
          thread_title: "Rent-pricing software",
        },
        elapsed_label: "3 yrs, 7 mos",
        diff: {
          ops: [],
          olderTokens: [],
          newerTokens: [],
          stats: { addedWords: 1, removedWords: 1, unchangedWords: 1, changeRatio: 0.5 },
        },
      };
      const compareScript = buildCompareAudioScript(mockCompare);
      expect(
        compareScript.chunks.some(
          (c) =>
            c.toneCue === "compare_marker" &&
            c.spokenText.includes("3 yrs, 7 mos")
        )
      ).toBe(true);

      // 3. Response script with Voice C Author's reply flag
      const responseWithFlag = repo.getResponse(
        SEED_IDS.responses.elenaOnCalloway2024,
        { userId: null }
      )!;
      const respScript = buildResponseAudioScript({
        responseWithFlag,
        responseBody: "Public listing scrapers differ from non-public lease pooling.",
      });
      const replyFlagChunk = respScript.chunks.find(
        (c) => c.voiceProfile === "voice_c_reply_flag"
      );
      expect(replyFlagChunk).toBeDefined();
      expect(replyFlagChunk!.spokenText.startsWith("Author's reply.")).toBe(true);

      // 4. Question results list script
      const qScript = buildQuestionResultsAudioScript({
        query: "How did Calloway's stance shift?",
        items: [
          {
            refType: "passage",
            refId: SEED_IDS.passages.calloway2021Quote,
            title: older.entry.title,
            sourceName: older.entry.source_name,
            sourceDate: older.entry.source_date,
            voice: "source",
            text: older.passages[0]!.text,
          },
          {
            refType: "note",
            refId: "note-1",
            title: "Author note",
            sourceName: "Maya Chen",
            sourceDate: "2024-10-14",
            voice: "author",
            text: "Note the rhetorical mirror.",
          },
        ],
      });
      expect(qScript.chunks.some((c) => c.voiceProfile === "voice_a_source")).toBe(true);
      expect(
        qScript.chunks.some(
          (c) =>
            c.voiceProfile === "voice_b_author" &&
            c.spokenText.startsWith("Note from Maya Chen.")
        )
      ).toBe(true);
    });
  });

  describe("Acceptance Test E2: Granular chunk caching & single-entry invalidation", () => {
    it("reuses all unchanged chunks when a single entry is edited", async () => {
      const repo = makeRepo();
      const cache = new AudioChunkCache();
      const tts = new LocalSyntheticTtsProvider();
      const synthSpy = vi.spyOn(tts, "synthesizeChunk");

      const detail1 = repo.getThreadDetail(SEED_IDS.threads.rentPricingSoftware, {
        userId: SEED_IDS.users.mayaChen,
      })!;
      const script1 = buildThreadAudioScript(detail1);
      const run1 = await synthesizeScriptWithCache(script1, tts, cache);

      expect(run1.cacheStats.hits).toBe(0);
      expect(run1.cacheStats.misses).toBe(script1.chunks.length);
      const initialCalls = synthSpy.mock.calls.length;

      // Second identical run -> 100% cache hit
      const run2 = await synthesizeScriptWithCache(script1, tts, cache);
      expect(run2.cacheStats.hits).toBe(script1.chunks.length);
      expect(run2.cacheStats.misses).toBe(0);
      expect(synthSpy.mock.calls.length).toBe(initialCalls);

      // Edit ONLY ONE entry (calloway2022VoteRecord) with required edit_note
      repo.updateEntry(
        SEED_IDS.entries.calloway2022VoteRecord,
        {
          body: "Senate Housing Committee Roll Call #412 certified amendment: 8 Ayes, 3 Nays with addendum noted.",
          edit_note: "Added Clerk addendum citation.",
        },
        { userId: SEED_IDS.users.mayaChen }
      );
      // Explicitly invalidate only the edited entry's chunks
      const removed = cache.invalidateEntry(SEED_IDS.entries.calloway2022VoteRecord);
      expect(removed).toBeGreaterThan(0);

      const detail2 = repo.getThreadDetail(SEED_IDS.threads.rentPricingSoftware, {
        userId: SEED_IDS.users.mayaChen,
      })!;
      const script2 = buildThreadAudioScript(detail2);
      expect(script2.version_hash).not.toBe(script1.version_hash);

      const run3 = await synthesizeScriptWithCache(script2, tts, cache);
      // Only the 2 chunks belonging to the edited entry (heading + body) should be synthesized
      const editedEntryChunks = script2.chunks.filter(
        (c) => c.entryId === SEED_IDS.entries.calloway2022VoteRecord
      ).length;
      expect(run3.cacheStats.misses).toBe(editedEntryChunks);
      expect(run3.cacheStats.hits).toBe(script2.chunks.length - editedEntryChunks);
      expect(run3.cacheStats.hits).toBeGreaterThan(5);
    });
  });

  describe("HttpTtsProvider adapter", () => {
    it("sends OpenAI Speech API request with mapped voice IDs", async () => {
      const local = new LocalSyntheticTtsProvider();
      const repo = makeRepo();
      const entryDetail = repo.getEntry(SEED_IDS.entries.calloway2021Interview, {
        userId: null,
      })!;
      const script = buildEntryAudioScript(entryDetail);
      const sampleWav = (await local.synthesizeChunk(script.chunks[0]!, "default")).audio;

      const fetchMock = vi.fn(async () =>
        new Response(Buffer.from(sampleWav), {
          status: 200,
          headers: { "content-type": "audio/wav" },
        })
      );

      const httpTts = new HttpTtsProvider({
        provider: "openai",
        apiKey: "test-key",
        fetchFn: fetchMock as unknown as typeof fetch,
      });

      const res = await httpTts.synthesizeChunk(script.chunks[1]!, "default");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(res.mime).toBe("audio/wav");
      expect(parseWavHeader(res.audio)).not.toBeNull();
    });
  });
});
