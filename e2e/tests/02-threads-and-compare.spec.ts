import { test, expect } from "@playwright/test";
import { SEED_IDS } from "@common-thread/fixtures";
import { attachRuntimeGuards, setThemeMode } from "./helpers.js";

test.describe("B1–B3, C1–C3, FIX #4, I2, J1, J2 — Thread Layouts, Entry Detail & Compare", () => {
  test("B1, FIX #4, I2, J1: Line layout renders chronological entries, year headings, compare arc, symbol key, phase & event_group headers, fast load", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page);

    const startMs = Date.now();
    await page.goto(`/threads/${SEED_IDS.threads.rentPricingSoftware}`, {
      waitUntil: "domcontentloaded",
    });
    const domMs = Date.now() - startMs;
    expect(domMs, `Public thread page DOMContentLoaded took ${domMs}ms (> 2000ms)`).toBeLessThan(
      2000
    );

    const lineLayout = page.getByTestId("thread-layout-line");
    await expect(lineLayout).toBeVisible();

    // Year headings in chronological order
    await expect(lineLayout.getByText("2021", { exact: true }).first()).toBeVisible();
    await expect(lineLayout.getByText("2024", { exact: true }).first()).toBeVisible();

    // Verify chronological ordering: 2021 interview appears above 2024 forum video
    const entry2021 = lineLayout.locator(
      `[data-entry-id="${SEED_IDS.entries.calloway2021Interview}"]`
    );
    const entry2024 = lineLayout.locator(
      `[data-entry-id="${SEED_IDS.entries.calloway2024ForumVideo}"]`
    );
    await expect(entry2021).toBeVisible();
    await expect(entry2024).toBeVisible();
    const box2021 = await entry2021.boundingBox();
    const box2024 = await entry2024.boundingBox();
    expect(box2021!.y).toBeLessThan(box2024!.y);

    // Dotted compare link banner & plain-language symbol key (I2)
    await expect(page.getByText(/Compare links:/i)).toBeVisible();
    await expect(page.locator('[data-symbol-key="rail"]')).toBeVisible();

    // FIX #4: Roadmap thread with Phase headers
    await page.goto(`/threads/${SEED_IDS.threads.rentControlRoadmap}`);
    await expect(page.getByRole("heading", { name: /Rent Control/i })).toBeVisible();
    await expect(page.getByText(/Phase/i).first()).toBeVisible();

    // FIX #4: Stabilization votes thread with Event group header
    await page.goto(`/threads/${SEED_IDS.threads.rentStabilizationVotes}`);
    await expect(page.getByText(/Event group/i).first()).toBeVisible();

    diag.assertClean();
  });

  test("B2 & J2: Switching Line -> Reader -> Sources preserves selected entry and supports j/k keyboard navigation", async ({
    page,
    viewport,
  }) => {
    const diag = attachRuntimeGuards(page);
    const isPhone = (viewport?.width ?? 1440) < 900;

    await page.goto(
      `/threads/${SEED_IDS.threads.rentPricingSoftware}?entry=${SEED_IDS.entries.calloway2022VoteRecord}`
    );
    const inspector = page.getByTestId("entry-detail-inspector");
    await expect(inspector).toBeVisible();
    await expect(inspector).toHaveAttribute(
      "data-entry-id",
      SEED_IDS.entries.calloway2022VoteRecord
    );

    if (isPhone) {
      // On phone inspector opens in a modal; close it first to click layout toggles cleanly
      const closeBtn = page.getByRole("button", { name: /Close/i }).first();
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }
    }

    // Switch to Reader layout
    await page.getByRole("radio", { name: "Reader", exact: true }).click();
    await expect(page.getByTestId("thread-layout-reader")).toBeVisible();

    if (!isPhone) {
      await expect(page.getByTestId("entry-detail-inspector")).toHaveAttribute(
        "data-entry-id",
        SEED_IDS.entries.calloway2022VoteRecord
      );
    }

    // Switch to Sources layout -> selection preserved (B2)
    await page.getByRole("radio", { name: "Sources", exact: true }).click();
    await expect(page.getByTestId("thread-layout-sources")).toBeVisible();

    if (!isPhone) {
      const srcInspector = page.getByTestId("entry-detail-inspector");
      await expect(srcInspector).toHaveAttribute(
        "data-entry-id",
        SEED_IDS.entries.calloway2022VoteRecord
      );

      // J2: Press 'j' to move to next entry, then 'k' to return
      await page.keyboard.press("j");
      await expect(srcInspector).not.toHaveAttribute(
        "data-entry-id",
        SEED_IDS.entries.calloway2022VoteRecord
      );
      await page.keyboard.press("k");
      await expect(srcInspector).toHaveAttribute(
        "data-entry-id",
        SEED_IDS.entries.calloway2022VoteRecord
      );
    }

    diag.assertClean();
  });

  test("B3: Entry detail shows highlighted passage, all 3 dates, version history, and source-backed-first responses", async ({
    page,
  }) => {
    const diag = attachRuntimeGuards(page);

    // 1. Edited 2-version entry: verify all 3 dates + expandable version history
    await page.goto(
      `/threads/${SEED_IDS.threads.rentPricingSoftware}?entry=${SEED_IDS.entries.calloway2022VoteRecord}`
    );
    const inspector = page.getByTestId("entry-detail-inspector");
    await expect(inspector).toBeVisible();
    await expect(inspector).toContainText("Source date:");
    await expect(inspector).toContainText("Event date:");
    await expect(inspector).toContainText("Added:");

    const editedBtn = inspector.getByRole("button", { name: /Edited on.*2 versions/i });
    await expect(editedBtn).toBeVisible();
    await editedBtn.click();
    await expect(inspector).toContainText("v1");
    await expect(inspector).toContainText("v2");
    await expect(inspector).toContainText("Edit note:");

    // 2. Passage deep link: verify passage highlighted + responses listed with source-backed Elena before Sam
    await page.goto(
      `/threads/${SEED_IDS.threads.rentPricingSoftware}?entry=${SEED_IDS.entries.calloway2024ForumVideo}&passage=${SEED_IDS.passages.calloway2024Quote}`
    );
    const passageEl = page.locator(
      `[data-passage-id="${SEED_IDS.passages.calloway2024Quote}"]`
    );
    await expect(passageEl).toBeVisible();
    await expect(passageEl).toContainText(/Modern pricing analytics software/i);

    const inspector2 = page.getByTestId("entry-detail-inspector");
    await expect(inspector2).toContainText(/2 responses/i);
    const inspectorText = await inspector2.innerText();
    expect(inspectorText.indexOf("Elena Vance")).toBeGreaterThan(-1);
    expect(inspectorText.indexOf("Sam Rivera")).toBeGreaterThan(-1);
    expect(inspectorText.indexOf("Elena Vance")).toBeLessThan(
      inspectorText.indexOf("Sam Rivera")
    );

    diag.assertClean();
  });

  test("C1–C3: Compare view shows 3 yrs, 7 mos elapsed rail, diff toggle, desktop side-by-side & phone stacked older-first", async ({
    page,
    viewport,
  }) => {
    const diag = attachRuntimeGuards(page);
    const isPhone = (viewport?.width ?? 1440) < 768;

    await page.goto(
      `/compare?a=passage:${SEED_IDS.passages.calloway2021Quote}&b=passage:${SEED_IDS.passages.calloway2024Quote}`
    );

    // C1: Elapsed mini-line shows "3 yrs, 7 mos"
    await expect(page.getByTestId("compare-elapsed-label")).toHaveText("3 yrs, 7 mos");

    // Check older vs newer panels layout (C1 desktop side-by-side, C3 phone stacked older-first)
    const panels = page.locator(".ct-compare-grid > *");
    await expect(panels).toHaveCount(2);
    const olderPanel = panels.nth(0);
    const newerPanel = panels.nth(1);
    await expect(olderPanel).toContainText("2021-03-14");
    await expect(newerPanel).toContainText("2024-10-14");

    const olderBox = await olderPanel.boundingBox();
    const newerBox = await newerPanel.boundingBox();
    expect(olderBox).not.toBeNull();
    expect(newerBox).not.toBeNull();

    if (isPhone) {
      // C3: Phone stacks older first vertically
      expect(olderBox!.y + olderBox!.height).toBeLessThanOrEqual(newerBox!.y + 4);
    } else {
      // C1: Desktop puts older left, newer right
      expect(olderBox!.x + olderBox!.width).toBeLessThanOrEqual(newerBox!.x + 4);
    }

    // C2: Diff toggle highlights removed (<del>) and added (<ins>) words when On, clears when Off
    await expect(olderPanel.locator("del.ct-diff-removed").first()).toBeVisible();
    await expect(newerPanel.locator("ins.ct-diff-added").first()).toBeVisible();

    const diffToggle = page.getByRole("button", { name: /Word diff: On/i });
    await diffToggle.click();
    await expect(page.getByRole("button", { name: /Word diff: Off/i })).toBeVisible();
    await expect(olderPanel.locator("del.ct-diff-removed")).toHaveCount(0);
    await expect(newerPanel.locator("ins.ct-diff-added")).toHaveCount(0);

    // Toggle back on & verify Dark theme renders cleanly
    await page.getByRole("button", { name: /Word diff: Off/i }).click();
    await expect(olderPanel.locator("del.ct-diff-removed").first()).toBeVisible();
    await setThemeMode(page, "Dark");
    await setThemeMode(page, "Light");

    diag.assertClean();
  });
});
