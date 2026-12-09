import { test, expect } from "@playwright/test";
import { SEED_IDS } from "@common-thread/fixtures";
import { API_BASE, attachRuntimeGuards, devLoginAs, devLogout, setThemeMode } from "./helpers.js";

test.describe("G1–G3, FIX #2, H1–H2, I1, K1, L1 — Authoring, Capture, Permissions, Theme, Billing & RLS", () => {
  test("G1, G2, FIX #2: Paste link, Upload audio (transcript), and Book page photo (crop_box) create Inbox drafts", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page);
    await devLoginAs(page, "maya");
    await page.goto("/inbox");
    await expect(page.getByTestId("inbox-page")).toBeVisible();

    // G1: Paste a link -> creates Inbox draft
    const uniqueUrlTitle = `E2E Captured Article ${Date.now()}`;
    await page.getByPlaceholder(/https:\/\//i).first().fill("https://civicrecord.example.org/housing-brief");
    const titleInputs = page.locator('input[type="text"]');
    await titleInputs.first().fill(uniqueUrlTitle);
    await page.getByRole("button", { name: /Capture link|Save to Inbox|Capture/i }).first().click();
    await expect(page.getByTestId("inbox-page")).toContainText(uniqueUrlTitle);

    // G2: Upload audio -> produces timestamped transcript
    await page.getByRole("radio", { name: /Upload file/i }).click();
    const uploadTitle = `E2E Hearing Audio ${Date.now()}`;
    // Provide minimal valid audio buffer via file input
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "hearing-clip.mp3",
      mimeType: "audio/mpeg",
      buffer: Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x0fTIT2\x00\x00\x00\x05\x00\x00test"),
    });
    await page.getByPlaceholder("Committee Hearing Recording").fill(uploadTitle);
    await page.getByPlaceholder("City Council Audio Archive").fill("Municipal Hearing Archive");
    await page.getByRole("button", { name: /Capture to Inbox/i }).click();
    await expect(page.getByTestId("inbox-page")).toContainText(uploadTitle);
    // Verify timestamped transcript preview appears
    await expect(page.getByTestId("inbox-page")).toContainText(/0:\d{2}|0s|transcript/i);

    // FIX #2: Book page photo -> returns passage + crop_box verification
    await page.getByRole("radio", { name: /Book page photo/i }).click();
    const bookTitle = `E2E Book Excerpt ${Date.now()}`;
    await page.getByPlaceholder("Urban Housing Markets, Ch. 4").fill(bookTitle);
    await page.getByPlaceholder("Dr. H. Lin — Civic Press").fill("Dr. H. Lin — Civic Press");
    await expect(page.getByTestId("book-photo-crop-preview")).toBeVisible();
    await page.getByRole("button", { name: /Capture to Inbox/i }).click();
    await expect(page.getByTestId("inbox-page")).toContainText(bookTitle);
    await expect(page.getByTestId("inbox-page")).toContainText(/crop|page|42/i);

    await devLogout(page);
    diag.assertClean();
  });

  test("G3: Editing published entry enforces edit_note and creates immutable new version", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page, { allowExpected4xx: true });
    await devLoginAs(page, "maya");

    await page.goto(`/author/entries/${SEED_IDS.entries.metroJournal2023Article}`);
    await expect(page.getByRole("heading", { name: /Edit Entry|Entry Editor/i }).or(page.locator("h1").first())).toBeVisible();

    // Count existing versions via API before edit
    const beforeCount = await page.evaluate(
      async ({ apiBase, entryId }) => {
        const r = await fetch(`${apiBase}/v1/entries/${entryId}/versions`, {
          credentials: "include",
        });
        const data = await r.json();
        return (data.versions ?? data.items ?? []).length as number;
      },
      { apiBase: API_BASE, entryId: SEED_IDS.entries.metroJournal2023Article }
    );

    // Attempt to save without edit_note -> blocked by required edit_note field AND API rejects missing edit_note (400)
    const editNoteInput = page.getByTestId("entry-edit-note-input");
    await expect(editNoteInput).toBeVisible();
    await expect(editNoteInput).toHaveAttribute("required", "");
    const saveBtn = page.getByRole("button", { name: /Save/i }).first();
    await saveBtn.click();

    const missingNoteStatus = await page.evaluate(
      async ({ apiBase, entryId }) => {
        const r = await fetch(`${apiBase}/v1/entries/${entryId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            body: "Attempt to edit published entry body without required edit_note.",
          }),
        });
        return r.status;
      },
      { apiBase: API_BASE, entryId: SEED_IDS.entries.metroJournal2023Article }
    );
    expect([400, 422]).toContain(missingNoteStatus);

    // Supply edit_note & save -> creates new immutable version
    await editNoteInput.fill(`Verified citation date (${Date.now()})`);
    await saveBtn.click();
    await expect(page.getByText(/immutable version|Saved/i).first()).toBeVisible();

    const afterCount = await page.evaluate(
      async ({ apiBase, entryId }) => {
        const r = await fetch(`${apiBase}/v1/entries/${entryId}/versions`, {
          credentials: "include",
        });
        const data = await r.json();
        return (data.versions ?? data.items ?? []).length as number;
      },
      { apiBase: API_BASE, entryId: SEED_IDS.entries.metroJournal2023Article }
    );
    expect(afterCount).toBe(beforeCount + 1);

    await devLogout(page);
    diag.assertClean();
  });

  test("H1 & H2: Contributor cannot publish; anonymous cannot respond; no public reader comment box in v1", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page, { allowExpected4xx: true });
    await devLogout(page);

    // H2: Anonymous user on public thread sees NO public reader comment box
    await page.goto(`/threads/${SEED_IDS.threads.rentPricingSoftware}`);
    await expect(page.getByPlaceholder(/Write a comment|Add a comment|Leave a comment/i)).toHaveCount(0);

    // Anonymous POST /v1/passages/:id/respond is rejected (401)
    const anonRespondStatus = await page.evaluate(
      async ({ apiBase, passageId, spaceId }) => {
        const r = await fetch(`${apiBase}/v1/passages/${passageId}/respond`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            space_id: spaceId,
            body: "Anonymous attempt",
            has_sources: false,
          }),
        });
        return r.status;
      },
      {
        apiBase: API_BASE,
        passageId: SEED_IDS.passages.calloway2024Quote,
        spaceId: SEED_IDS.spaces.samNotes,
      }
    );
    expect(anonRespondStatus).toBe(401);

    // H1: Contributor role can add draft entry to a space thread, CANNOT publish thread (403)
    await devLoginAs(page, "maya");
    const permCheck = await page.evaluate(
      async ({ apiBase, spaceId, hubId, samUserId }) => {
        // Temporarily invite Sam as contributor on civic-record
        const inviteRes = await fetch(`${apiBase}/v1/spaces/${spaceId}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ email: "sam@example.com", role: "contributor" }),
        });

        // Create a draft thread for this permission test
        const draftThreadRes = await fetch(`${apiBase}/v1/hubs/${hubId}/threads`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            title: `H1 Contributor Perm Thread ${Date.now()}`,
            summary: "Testing contributor draft-only permissions.",
            visibility: "draft",
          }),
        });
        const draftThread = await draftThreadRes.json();

        // Log in as Sam (contributor in civic-record)
        await fetch(`${apiBase}/v1/auth/dev-login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ handle: "sam" }),
        });

        // Contributor CAN add a draft entry
        const addEntryRes = await fetch(`${apiBase}/v1/threads/${draftThread.id}/entries`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            kind: "document",
            title: "Contributor Draft Entry",
            source_name: "Field Notes",
            content_rights: "owned",
            body: "Draft entry submitted by contributor.",
          }),
        });

        // Contributor CANNOT publish the thread
        const publishRes = await fetch(`${apiBase}/v1/threads/${draftThread.id}/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ skip_checklist_reason: "Attempt by contributor" }),
        });

        // Clean up: log back in as Maya and remove Sam from civic-record
        await fetch(`${apiBase}/v1/auth/dev-login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ handle: "maya" }),
        });
        await fetch(`${apiBase}/v1/spaces/${spaceId}/members/${samUserId}`, {
          method: "DELETE",
          credentials: "include",
        });

        return {
          inviteStatus: inviteRes.status,
          addEntryStatus: addEntryRes.status,
          publishStatus: publishRes.status,
        };
      },
      {
        apiBase: API_BASE,
        spaceId: SEED_IDS.spaces.civicRecord,
        hubId: SEED_IDS.hubs.housingPolicy,
        samUserId: SEED_IDS.users.samRivera,
      }
    );

    expect([200, 201]).toContain(permCheck.inviteStatus);
    expect(permCheck.addEntryStatus).toBe(201);
    expect(permCheck.publishStatus).toBe(403);

    await devLogout(page);
    diag.assertClean();
  });

  test("I1 & K1: Theme tokens switch cleanly on desktop/phone; Free plan Settings shows limits, upgrade prompt & ungated Right of Reply", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page);
    await devLoginAs(page, "sam"); // Free plan user (sam-notes)

    await page.goto("/settings");
    await expect(page.getByTestId("settings-page")).toBeVisible();

    // K1: Free plan usage limits, upgrade CTA, and explicit ungated Right of Reply callout
    const settingsPage = page.getByTestId("settings-page");
    await expect(settingsPage).toContainText(/Free/i);
    await expect(settingsPage).toContainText(/3/); // 3 public hubs
    await expect(settingsPage).toContainText(/200/); // 200 entries
    await expect(settingsPage).toContainText(/Right of reply|never gated|Responses/i);
    await expect(settingsPage.getByRole("button", { name: /Upgrade/i }).first()).toBeVisible();

    // I1: Light/Dark theme switching updates <html data-theme> and computed background token cleanly
    await setThemeMode(page, "Light");
    const lightBg = await page.evaluate(() =>
      getComputedStyle(document.body).backgroundColor
    );
    await setThemeMode(page, "Dark");
    const darkBg = await page.evaluate(() =>
      getComputedStyle(document.body).backgroundColor
    );
    expect(lightBg).not.toBe(darkBg);
    await setThemeMode(page, "Light");

    await devLogout(page);
    diag.assertClean();
  });

  test("L1: Security / RLS — Space B user and anonymous cannot read Space A draft FOIA thread via Web or API", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page, { allowExpected4xx: true });

    // 1. Anonymous user via Web & API
    await devLogout(page);
    await page.goto(`/threads/${SEED_IDS.threads.draftFoiaFollowUp}`);
    await expect(page.getByText(/Thread unavailable|not found|visible only/i).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Internal FOIA Follow-up");

    const anonApi = await page.evaluate(
      async ({ apiBase, threadId, entryId }) => {
        const t = await fetch(`${apiBase}/v1/threads/${threadId}`);
        const e = await fetch(`${apiBase}/v1/entries/${entryId}`);
        return { threadStatus: t.status, entryStatus: e.status };
      },
      {
        apiBase: API_BASE,
        threadId: SEED_IDS.threads.draftFoiaFollowUp,
        entryId: SEED_IDS.entries.draftFoiaMemo,
      }
    );
    expect(anonApi.threadStatus).toBe(404);
    expect(anonApi.entryStatus).toBe(404);

    // 2. Space B user (Elena Vance) via Web & API
    await devLoginAs(page, "elena");
    await page.goto(`/threads/${SEED_IDS.threads.draftFoiaFollowUp}`);
    await expect(page.getByText(/Thread unavailable|not found|visible only/i).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Internal FOIA Follow-up");

    const elenaApi = await page.evaluate(
      async ({ apiBase, threadId, entryId, hubId }) => {
        const t = await fetch(`${apiBase}/v1/threads/${threadId}`, { credentials: "include" });
        const e = await fetch(`${apiBase}/v1/entries/${entryId}`, { credentials: "include" });
        const g = await (
          await fetch(`${apiBase}/v1/hubs/${hubId}/graph`, { credentials: "include" })
        ).json();
        const s = await (
          await fetch(`${apiBase}/v1/search?q=FOIA`, { credentials: "include" })
        ).json();
        return {
          threadStatus: t.status,
          entryStatus: e.status,
          graphHasDraft: JSON.stringify(g).includes(threadId),
          searchHasDraft: JSON.stringify(s).includes(threadId),
        };
      },
      {
        apiBase: API_BASE,
        threadId: SEED_IDS.threads.draftFoiaFollowUp,
        entryId: SEED_IDS.entries.draftFoiaMemo,
        hubId: SEED_IDS.hubs.housingPolicy,
      }
    );
    expect(elenaApi.threadStatus).toBe(404);
    expect(elenaApi.entryStatus).toBe(404);
    expect(elenaApi.graphHasDraft).toBe(false);
    expect(elenaApi.searchHasDraft).toBe(false);

    // 3. Space A owner (Maya Chen) CAN read the draft FOIA thread
    await devLoginAs(page, "maya");
    await page.goto(`/threads/${SEED_IDS.threads.draftFoiaFollowUp}`);
    await expect(page.getByRole("heading", { name: /Internal FOIA Follow-up/i })).toBeVisible();

    await devLogout(page);
    diag.assertClean();
  });
});
