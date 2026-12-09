import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FAIR_USE_LIMITS } from "@common-thread/schema";
import {
  HttpEmailProvider,
  LocalBookPhotoExtractorProvider,
  LocalFileStorageProvider,
  LocalTranscriptionProvider,
  MemoryEmailProvider,
  MemoryStorageProvider,
  S3StorageProvider,
  SafeLinkExtractorProvider,
  WhisperHttpTranscriptionProvider,
  createLocalDevProviders,
} from "../src/index.js";

describe("@common-thread/providers", () => {
  describe("Acceptance Test G2: TranscriptionProvider", () => {
    it("generates deterministic word-timestamped transcripts locally", async () => {
      const transcriber = new LocalTranscriptionProvider();
      const res = await transcriber.transcribeDetailed({
        storage_key: "media/civic-record/senate-hearing-2024.wav",
        mime: "audio/wav",
        speakerName: "Sen. Calloway",
        hintText:
          "Regulators need stronger empirical evidence. We should review lease data carefully.",
      });

      expect(res.segments).toHaveLength(2);
      expect(res.words.length).toBeGreaterThan(8);
      expect(res.duration_s).toBeGreaterThan(0);

      // Verify monotonically non-decreasing word timestamps
      for (let i = 1; i < res.words.length; i++) {
        expect(res.words[i]!.start).toBeGreaterThanOrEqual(
          res.words[i - 1]!.start
        );
      }

      const plain = await transcriber.transcribe({
        storage_key: "media/civic-record/hearing.mp3",
        mime: "audio/mpeg",
      });
      expect(plain.length).toBeGreaterThanOrEqual(1);
    });

    it("adapts external Whisper HTTP responses into segments & word timestamps", async () => {
      const fetchMock = vi.fn(async () =>
        new Response(
          JSON.stringify({
            text: "Committee roll call passed.",
            duration: 3.2,
            language: "en",
            words: [
              { word: "Committee", start: 0, end: 0.8 },
              { word: "roll", start: 0.8, end: 1.4 },
              { word: "call", start: 1.4, end: 2.0 },
              { word: "passed.", start: 2.0, end: 3.2 },
            ],
            segments: [
              { start: 0, end: 3.2, text: "Committee roll call passed." },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

      const whisper = new WhisperHttpTranscriptionProvider({
        apiKey: "test-key",
        fetchFn: fetchMock as unknown as typeof fetch,
      });

      const res = await whisper.transcribeDetailed({
        storage_key: "media/test.wav",
        mime: "audio/wav",
        audioBuffer: new Uint8Array([1, 2, 3, 4]),
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(res.segments).toHaveLength(1);
      expect(res.words).toHaveLength(4);
    });
  });

  describe("Acceptance Test G1: SafeLinkExtractorProvider & Fair-Use Enforcement", () => {
    it("extracts HTML metadata & enforces fair-use 1500-char excerpt bound on third-party articles", async () => {
      const longParagraph = "Housing affordability policy analysis. ".repeat(80); // > 3000 chars
      const html = `
        <html>
          <head>
            <title>Fallback Title</title>
            <meta property="og:title" content="City Council Reviews Algorithmic Rent Bills" />
            <meta property="og:site_name" content="Metro Policy Journal" />
            <meta property="article:published_time" content="2024-11-02T10:00:00Z" />
            <meta name="author" content="Jordan Reyes" />
            <link rel="canonical" href="https://metropolicy.org/2024/11/02/rent-bills" />
          </head>
          <body>
            <article>
              <p>${longParagraph}</p>
            </article>
          </body>
        </html>
      `;

      const fetchMock = vi.fn(async () =>
        new Response(html, {
          status: 200,
          headers: { "content-type": "text/html" },
        })
      );

      const extractor = new SafeLinkExtractorProvider({
        fetchFn: fetchMock as unknown as typeof fetch,
      });

      const res = await extractor.extract({
        url: "https://metropolicy.org/2024/11/02/rent-bills",
      });

      expect(res.extraction_mode).toBe("live_fetch");
      expect(res.title).toBe("City Council Reviews Algorithmic Rent Bills");
      expect(res.source_name).toBe("Metro Policy Journal");
      expect(res.author).toBe("Jordan Reyes");
      expect(res.published_date).toBe("2024-11-02");
      expect(res.content_rights).toBe("third_party_excerpt");
      expect(res.fair_use_truncated).toBe(true);
      expect(res.excerpt.length).toBeLessThanOrEqual(
        FAIR_USE_LIMITS.maxExcerptChars
      );
    });

    it("falls back deterministically offline so sandboxed tests always succeed", async () => {
      const failingFetch = vi.fn(async () => {
        throw new Error("ENOTFOUND offline");
      });

      const extractor = new SafeLinkExtractorProvider({
        fetchFn: failingFetch as unknown as typeof fetch,
      });

      const res = await extractor.extract({
        url: "https://metrojournal.example.com/2024/05/12/rent-pricing-investigation",
      });

      expect(res.extraction_mode).toBe("offline_fallback");
      expect(res.title).toContain("Rent pricing investigation");
      expect(res.published_date).toBe("2024-05-12");
      expect(res.excerpt.length).toBeGreaterThan(10);
    });

    it("blocks private/loopback hosts for SSRF protection and enforces size limits", async () => {
      const extractor = new SafeLinkExtractorProvider();

      await expect(
        extractor.extract({ url: "http://127.0.0.1:4000/v1/me" })
      ).rejects.toThrow(/SSRF/i);

      await expect(
        extractor.extract({ url: "http://169.254.169.254/latest/meta-data" })
      ).rejects.toThrow(/SSRF/i);

      await expect(
        extractor.extract({ url: "file:///etc/passwd" })
      ).rejects.toThrow(/Unsupported URL protocol/i);

      const bigFetch = vi.fn(async () =>
        new Response("x".repeat(5000), {
          status: 200,
          headers: { "content-length": "5000" },
        })
      );
      const capped = new SafeLinkExtractorProvider({
        fetchFn: bigFetch as unknown as typeof fetch,
      });
      await expect(
        capped.extract({ url: "https://public-site.org/big", maxBytes: 1024 })
      ).rejects.toThrow(/max allowed size/i);
    });
  });

  describe("FIX #2: BookPhotoExtractorProvider", () => {
    it("follows guided user prompt ('Use the paragraph where she explains window light') and returns crop_box + citation", async () => {
      const bookExtractor = new LocalBookPhotoExtractorProvider();
      const res = await bookExtractor.extractBookPassage({
        storage_key: "media/book-photo/natural-light-p64.jpg",
        instruction: "Use the paragraph where she explains window light",
      });

      expect(res.text.toLowerCase()).toContain("window light");
      expect(res.confidence).toBeGreaterThanOrEqual(0.9);
      expect(res.crop_box.x).toBeGreaterThanOrEqual(0);
      expect(res.crop_box.width).toBeGreaterThan(0);
      expect(res.crop_box.page_number).toBe(64);
      expect(res.suggested_citation.title).toBe("Natural Light & Frame");
      expect(res.suggested_citation.author).toBe("Clara Morales");
      expect(res.fair_use_compliant).toBe(true);
    });

    it("selects best matching paragraph from custom multi-paragraph pageTextHint with surrounding context", async () => {
      const bookExtractor = new LocalBookPhotoExtractorProvider();
      const page = [
        "Chapter 2 introduces camera lenses and focal lengths.",
        "When she explains window light, she advises turning off overhead lamps so directional daylight sculpts the portrait cleanly.",
        "Later sections cover outdoor shade and reflector placement.",
      ].join("\n\n");

      const res = await bookExtractor.extractBookPassage({
        storage_key: "media/book-photo/portrait-guide-p42.jpg",
        pageTextHint: page,
        instruction: "Use the paragraph where she explains window light",
        bookHint: { title: "Portrait Craft", author: "A. Lin" },
      });

      expect(res.text).toContain("directional daylight");
      expect(res.context_before).toContain("focal lengths");
      expect(res.context_after).toContain("outdoor shade");
      expect(res.suggested_citation.page_number).toBe(42);
    });
  });

  describe("StorageProvider & EmailProvider", () => {
    it("persists files safely on local disk and blocks path traversal", async () => {
      const dir = mkdtempSync(join(tmpdir(), "ct-media-test-"));
      try {
        const storage = new LocalFileStorageProvider({ baseDir: dir });
        const put = await storage.put("audio/test.wav", new Uint8Array([82, 73, 70, 70]), "audio/wav");
        expect(put.checksum.startsWith("sha256:")).toBe(true);
        expect(await storage.exists("audio/test.wav")).toBe(true);

        const loaded = await storage.get("audio/test.wav");
        expect(loaded?.size).toBe(4);
        expect(loaded?.contentType).toBe("audio/wav");

        await expect(storage.put("../escape.txt", "nope")).rejects.toThrow(
          /Invalid storage key/i
        );

        expect(await storage.delete("audio/test.wav")).toBe(true);
        expect(await storage.exists("audio/test.wav")).toBe(false);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("supports MemoryStorageProvider, S3StorageProvider, MemoryEmailProvider, HttpEmailProvider, and createLocalDevProviders", async () => {
      const mem = new MemoryStorageProvider();
      await mem.put("clips/a.txt", "hello", "text/plain");
      expect((await mem.get("clips/a.txt"))?.size).toBe(5);

      const s3Fetch = vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") return new Response(null, { status: 200 });
        return new Response("hello-s3", { status: 200 });
      });
      const s3 = new S3StorageProvider({
        endpoint: "https://s3.example.internal",
        bucket: "ct-media",
        fetchFn: s3Fetch as unknown as typeof fetch,
      });
      await s3.put("test.txt", "hello-s3", "text/plain");
      const got = await s3.get("test.txt");
      expect(got?.size).toBe(8);

      const email = new MemoryEmailProvider();
      await email.sendMagicLink({
        email: "maya@civicrecord.org",
        url: "http://localhost:3000/auth?token=abc",
        token: "abc",
      });
      await email.sendNotification({
        to: "maya@civicrecord.org",
        subject: "New response",
        text: "Elena responded to your passage.",
      });
      expect(email.outbox).toHaveLength(2);

      const resendFetch = vi.fn(async () => new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
      const httpEmail = new HttpEmailProvider({
        provider: "resend",
        apiKey: "re_test",
        from: "noreply@commonthread.local",
        fetchFn: resendFetch as unknown as typeof fetch,
      });
      await httpEmail.sendMagicLink({
        email: "maya@civicrecord.org",
        url: "https://app.example/cb",
        token: "tok",
      });
      expect(resendFetch).toHaveBeenCalledTimes(1);

      const bundle = createLocalDevProviders({ useMemoryStorage: true });
      expect(bundle.linkExtractor).toBeDefined();
      expect(bundle.bookPhoto).toBeDefined();
      expect(bundle.transcription).toBeDefined();
      expect(bundle.storage).toBeDefined();
    });
  });
});
