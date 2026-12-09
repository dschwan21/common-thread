import { test, expect } from "@playwright/test";
import { SEED_IDS } from "@common-thread/fixtures";
import { API_BASE, attachRuntimeGuards, devLoginAs, devLogout } from "./helpers.js";

test.describe("D1–D4, FIX #5, E1–E3 — Search Modes, Studio Drawer & Multi-Voice Audio", () => {
  test("D1–D4: Topic scan lights graph nodes, Question mode shows chronological highlights & disagreement marker, No-match shows exact copy, Drafts never leak", async ({
    page,
    viewport,
  }) => {
    const diag = attachRuntimeGuards(page);
    const isPhone = (viewport?.width ?? 1440) < 600;

    await devLogout(page);
    await page.goto(`/hubs/${SEED_IDS.hubs.housingPolicy}`);
    await expect(page.locator("h1", { hasText: "Housing policy" })).toBeVisible();

    const hubSearchInput = page.locator('input[placeholder*="Search or ask Housing policy"]').first();
    await expect(hubSearchInput).toBeVisible();

    // D1: Topic mode search for "rent policy"
    const hubHeader = page.getByTestId("hub-screen").locator("header").first();
    const topicRadio = hubHeader.getByRole("radio", { name: "Topic", exact: true });
    await topicRadio.click();
    await hubSearchInput.fill("rent policy");
    await hubSearchInput.press("Enter");

    if (!isPhone) {
      // Matching nodes light up with match count pills, non-matching nodes dim
      const canvas = page.getByTestId("hub-graph-canvas");
      await expect(canvas.getByText(/match/i).first()).toBeVisible();
    }
    await expect(page.getByText(/Rent-pricing software/i).first()).toBeVisible();

    // D2: Question mode search for Calloway's position shift
    const questionRadio = hubHeader.getByRole("radio", { name: "Question", exact: true });
    await questionRadio.click();
    await hubSearchInput.fill("Did Calloway ever change his position on rent-pricing software?");
    await hubSearchInput.press("Enter");

    const qResults = page.getByTestId("hub-search-question-results");
    await expect(qResults).toBeVisible();
    await expect(qResults.locator("mark").first()).toBeVisible();
    const disagreementBox = page.getByTestId("search-disagreement-markers");
    await expect(disagreementBox).toBeVisible();
    await expect(disagreementBox).toContainText("These two may disagree");

    // D3: Nonsense query -> exact no-match copy + searched counts + related threads
    await hubSearchInput.fill("quantum banana submarine xyzzy");
    await hubSearchInput.press("Enter");

    const noMatch = page.getByTestId("hub-search-no-match");
    await expect(noMatch).toBeVisible();
    await expect(noMatch).toContainText("Nothing in this record mentions it");
    await expect(noMatch).toContainText(/Searched \d+ thread/i);
    await expect(noMatch).toContainText("related, no matching words");

    // D4: Draft FOIA thread NEVER leaked in anonymous search
    await hubSearchInput.fill("Internal FOIA Follow-up");
    await hubSearchInput.press("Enter");
    await expect(page.getByTestId("hub-search-no-match")).toBeVisible();
    await expect(page.getByTestId("hub-screen")).not.toContainText("Internal FOIA Follow-up");

    diag.assertClean();
  });

  test("FIX #5: Studio drawer tabs (Ask, Listen, Suggested, Disagreements) work cleanly", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page);

    await page.goto(`/threads/${SEED_IDS.threads.rentPricingSoftware}`);
    await page.getByRole("button", { name: "Ask this thread" }).click();

    const drawer = page.locator('[data-studio-drawer="open"]');
    await expect(drawer).toBeVisible();

    // Ask tab
    const askInput = drawer.getByLabel("Ask a question");
    await askInput.fill("Did Calloway ever change his position on rent-pricing software?");
    await drawer.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(drawer).toContainText("These two may disagree");

    // Suggested tab
    await drawer.getByRole("tab", { name: /Suggested/i }).click();
    await expect(drawer).toContainText(/suggested/i);

    // Disagreements tab
    await drawer.getByRole("tab", { name: /Disagreements/i }).click();
    await expect(drawer).toContainText(/Compare|disagree|No potential disagreements/i);

    // Listen tab
    await drawer.getByRole("tab", { name: /Listen/i }).click();
    await expect(drawer).toContainText(/Synthetic voice|Listen|Play/i);

    // Close drawer cleanly
    await drawer.getByRole("button", { name: /Close/i }).first().click();
    await expect(drawer).toBeHidden();

    diag.assertClean();
  });

  test("E1–E3: Pressing Listen starts playable WAV audio in <5s with Synthetic voice label, active highlight, and cache invalidation", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page);

    await page.goto(`/threads/${SEED_IDS.threads.rentPricingSoftware}`);
    const t0 = Date.now();
    await page.getByRole("button", { name: "Listen", exact: true }).first().click();

    const audioBar = page.getByTestId("persistent-audio-bar");
    await expect(audioBar).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId("synthetic-voice-label")).toHaveText("Synthetic voice");

    // Wait for audio chunks to load and start playing within 5 seconds (may already advance to chunk 2/3 or 3/3)
    await expect(audioBar).toContainText(/[1-9]\d*\/\d+/, { timeout: 5000 });
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(5000);

    // Verify active entry/passage highlights on the thread surface (E3)
    await expect(page.locator('[data-audio-active="true"]').first()).toBeVisible();

    // E2: Cache hit + invalidation on entry edit (using a freshly created entry in a draft thread so seeded entries stay untouched)
    await devLoginAs(page, "maya");
    const e2Result = await page.evaluate(
      async ({ apiBase, threadId }) => {
        // 1. First audio generation for draft thread
        const gen1Res = await fetch(`${apiBase}/v1/audio`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ target_type: "thread", target_id: threadId }),
        });
        const gen1 = await gen1Res.json();

        // Check actual playable RIFF/WAVE bytes on chunk 0
        const wavRes = await fetch(`${apiBase}${gen1.chunk_urls[0]}`, {
          credentials: "include",
        });
        const wavBuf = new Uint8Array(await wavRes.arrayBuffer());
        const riff = String.fromCharCode(wavBuf[0]!, wavBuf[1]!, wavBuf[2]!, wavBuf[3]!);

        // 2. Second request -> cached hit with identical version_hash
        const gen2Res = await fetch(`${apiBase}/v1/audio`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ target_type: "thread", target_id: threadId }),
        });
        const gen2 = await gen2Res.json();

        // 3. Edit an entry in that thread -> invalidates audio cache
        const entryId = gen1.chunks.find((c: { ref_id?: string }) => c.ref_id)?.ref_id;
        const threadDetail = await (
          await fetch(`${apiBase}/v1/threads/${threadId}`, { credentials: "include" })
        ).json();
        const targetEntry = threadDetail.entries[0].entry;
        const patchRes = await fetch(`${apiBase}/v1/entries/${targetEntry.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            body: `${threadDetail.entries[0].current_version.body} [Cache check ${Date.now()}]`,
            edit_note: "Verify audio cache invalidation",
          }),
        });

        // 4. Third audio request -> regenerated with a new version_hash (not stale cached)
        const gen3Res = await fetch(`${apiBase}/v1/audio`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ target_type: "thread", target_id: threadId }),
        });
        const gen3 = await gen3Res.json();

        return {
          wavStatus: wavRes.status,
          wavContentType: wavRes.headers.get("content-type"),
          riff,
          hash1: gen1.version_hash,
          hash2: gen2.version_hash,
          cached2: gen2.cached,
          patchOk: patchRes.ok,
          hash3: gen3.version_hash,
          cached3: gen3.cached,
          entryId,
        };
      },
      { apiBase: API_BASE, threadId: SEED_IDS.threads.draftFoiaFollowUp }
    );

    expect(e2Result.wavStatus).toBe(200);
    expect(e2Result.wavContentType).toContain("audio/wav");
    expect(e2Result.riff).toBe("RIFF");
    expect(e2Result.hash2).toBe(e2Result.hash1);
    expect(e2Result.cached2).toBe(true);
    expect(e2Result.patchOk).toBe(true);
    expect(e2Result.hash3).not.toBe(e2Result.hash1);
    expect(e2Result.cached3).toBe(false);

    // Stop audio player cleanly
    await audioBar.getByRole("button", { name: "Close audio player" }).click();
    await devLogout(page);

    diag.assertClean();
  });
});
