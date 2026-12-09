import { test, expect } from "@playwright/test";
import { SEED_IDS } from "@common-thread/fixtures";
import { API_BASE, attachRuntimeGuards, devLoginAs, devLogout } from "./helpers.js";

test.describe("F1–F6, FIX #3 — Responses, Guaranteed Reply Flag & Version Integrity", () => {
  test("F3 & F4: Seeded answered response shows non-hideable Author's reply beside anchor (desktop) / under anchor (phone); unanswered shows Author notified on", async ({
    page,
    viewport,
  }) => {
    const diag = attachRuntimeGuards(page);
    const isPhone = (viewport?.width ?? 1440) < 768;

    // F3: Elena's response with Maya's guaranteed Reply Flag visible WITHOUT clicking
    await page.goto(`/responses/${SEED_IDS.responses.elenaOnCalloway2024}`);
    const anchor = page.getByTestId("response-anchor-block");
    const replyFlag = page.getByTestId("guaranteed-reply-flag");
    await expect(anchor).toBeVisible();
    await expect(replyFlag).toBeVisible();

    // Immutable quote + mandatory "See full context" link
    await expect(anchor).toContainText(/Modern pricing analytics software/i);
    await expect(anchor.getByRole("link", { name: "See full context" })).toBeVisible();

    // Reply Flag content immediately visible without clicking
    await expect(replyFlag).toContainText("Author's reply");
    await expect(replyFlag).toContainText(/Maya Chen/i);

    const anchorBox = await anchor.boundingBox();
    const flagBox = await replyFlag.boundingBox();
    expect(anchorBox).not.toBeNull();
    expect(flagBox).not.toBeNull();

    if (isPhone) {
      // Phone: under anchor
      expect(flagBox!.y).toBeGreaterThanOrEqual(anchorBox!.y + anchorBox!.height - 4);
    } else {
      // Desktop: beside anchor
      expect(flagBox!.x).toBeGreaterThanOrEqual(anchorBox!.x + anchorBox!.width - 4);
    }

    // F4: Sam's unanswered response shows "Author notified on <date>"
    await page.goto(`/responses/${SEED_IDS.responses.samOnCalloway2024}`);
    const notified = page.getByTestId("author-notified-label");
    await expect(notified).toBeVisible();
    await expect(notified).toContainText(/Author notified on \d{4}-\d{2}-\d{2}/i);
    await expect(page.getByRole("link", { name: "See full context" })).toBeVisible();

    diag.assertClean();
  });

  test("F1, F2, F3, F5, F6: Create notes-only response, attach Author's reply, verify non-deletable by quoted author, and verify version-drift notice after original edit", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page, { allowExpected4xx: true });

    // Setup: Maya creates a fresh published entry + passage in a published thread so F5 is repeatable across desktop & phone
    await devLoginAs(page, "maya");
    const setup = await page.evaluate(
      async ({ apiBase, threadId }) => {
        const entryRes = await fetch(`${apiBase}/v1/threads/${threadId}/entries`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            kind: "record",
            title: `E2E Anchor Entry ${Date.now()}`,
            source_name: "State Housing Archive",
            source_date: "2024-06-01",
            content_rights: "public_record",
            body: "Original public hearing statement v1 regarding municipal rent stabilization benchmarks.",
          }),
        });
        const entryPayload = await entryRes.json();
        const passageRes = await fetch(`${apiBase}/v1/entries/${entryPayload.entry.id}/passages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            entry_version_id: entryPayload.version.id,
            start_offset: 0,
            end_offset: 86,
            text: "Original public hearing statement v1 regarding municipal rent stabilization benchmarks.",
          }),
        });
        const passage = await passageRes.json();
        return {
          entryId: entryPayload.entry.id as string,
          passageId: passage.id as string,
        };
      },
      { apiBase: API_BASE, threadId: SEED_IDS.threads.evictionNoticeHearings }
    );

    // F1 & F2: Sign in as Sam (reader/responder) and submit a notes-only response via UI
    await devLoginAs(page, "sam");
    await page.goto(
      `/threads/${SEED_IDS.threads.evictionNoticeHearings}?entry=${setup.entryId}&passage=${setup.passageId}`
    );

    const inspector = page.getByTestId("entry-detail-inspector");
    await expect(inspector).toBeVisible();
    await inspector.getByRole("button", { name: /Respond/i }).first().click();

    const responseTitle = `Sam notes-only response ${Date.now()}`;
    await inspector.getByPlaceholder(/Short title|response title/i).first().fill(responseTitle);
    await inspector
      .locator("textarea")
      .first()
      .fill("Notes-only response highlighting that the municipal benchmark omits utility passthroughs.");
    await inspector.getByRole("button", { name: /Publish response/i }).click();

    // Redirects to /responses/<id>
    await expect(page).toHaveURL(/\/responses\/[0-9a-f-]+/i);
    const responseUrl = page.url();
    const responseId = responseUrl.split("/responses/")[1]!.split("?")[0]!;

    // Verify immutable quote, mandatory "See full context" link, and "Author notified on ..." (F1, F2, F4)
    const anchor = page.getByTestId("response-anchor-block");
    await expect(anchor).toContainText(
      "Original public hearing statement v1 regarding municipal rent stabilization benchmarks."
    );
    const fullContextLink = anchor.getByRole("link", { name: "See full context" });
    await expect(fullContextLink).toBeVisible();
    await expect(fullContextLink).toHaveAttribute(
      "href",
      new RegExp(`/threads/${SEED_IDS.threads.evictionNoticeHearings}`)
    );
    await expect(page.getByTestId("author-notified-label")).toContainText(/Author notified on/i);

    // F3 & F6: Sign in as Maya (quoted author) -> attach Author's reply; verify no delete/hide button exists
    await devLoginAs(page, "maya");
    await page.goto(`/responses/${responseId}`);
    const replyFlag = page.getByTestId("guaranteed-reply-flag");
    await expect(replyFlag).toBeVisible();

    // F6: Quoted author has NO delete or hide button for the response
    await expect(page.getByRole("button", { name: /Delete response|Hide response/i })).toHaveCount(0);
    // And API rejects DELETE on /v1/responses/:id
    const deleteStatus = await page.evaluate(
      async ({ apiBase, rid }) => {
        const r = await fetch(`${apiBase}/v1/responses/${rid}`, {
          method: "DELETE",
          credentials: "include",
        });
        return r.status;
      },
      { apiBase: API_BASE, rid: responseId }
    );
    expect([403, 404, 405]).toContain(deleteStatus);

    // Attach Author's reply flag (F3)
    await replyFlag.getByRole("button", { name: /Add Author's reply|Attach reply|Reply/i }).first().click();
    const authorReplyText = "Clarification: utility passthroughs are tabulated separately in Appendix B.";
    await replyFlag.locator("textarea").first().fill(authorReplyText);
    await replyFlag.getByRole("button", { name: /Publish Author's reply/i }).click();
    await expect(replyFlag).toContainText(authorReplyText);

    // F5: Maya edits the original entry with a required edit_note -> Response shows drift notice + View current / View as quoted
    const patchOk = await page.evaluate(
      async ({ apiBase, entryId }) => {
        const r = await fetch(`${apiBase}/v1/entries/${entryId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            body: "Updated public hearing statement v2 clarifying municipal rent stabilization and utility passthroughs.",
            edit_note: "Added Appendix B clarification to primary record.",
          }),
        });
        return r.ok;
      },
      { apiBase: API_BASE, entryId: setup.entryId }
    );
    expect(patchOk).toBe(true);

    // Revisit response page -> verify drift notice + View current / View as quoted toggle (F5)
    await page.goto(`/responses/${responseId}`);
    const anchorAfterEdit = page.getByTestId("response-anchor-block");
    await expect(anchorAfterEdit).toContainText("The original changed after this was quoted");
    await expect(anchorAfterEdit).toContainText("Original public hearing statement v1");

    const viewCurrentBtn = anchorAfterEdit.getByRole("button", { name: "View current" });
    const viewQuotedBtn = anchorAfterEdit.getByRole("button", { name: "View as quoted" });
    await expect(viewCurrentBtn).toBeVisible();
    await expect(viewQuotedBtn).toBeVisible();

    await viewCurrentBtn.click();
    await expect(anchorAfterEdit).toContainText("Updated public hearing statement v2");
    await viewQuotedBtn.click();
    await expect(anchorAfterEdit).toContainText("Original public hearing statement v1");

    await devLogout(page);
    diag.assertClean();
  });
});
