import { test, expect } from "@playwright/test";
import { SEED_IDS } from "@common-thread/fixtures";
import { attachRuntimeGuards, setThemeMode } from "./helpers.js";

test.describe("A1–A5, FIX #1, I2, J2 — Hub Graph, Portals, Fold Persistence, Stress 300 & Index", () => {
  test("A1, FIX #1, I2: Housing policy hub renders subjects, multi-subject edges, compare link, symbol key, and double-ring child hub portal", async ({
    page,
    viewport,
  }) => {
    const diag = attachRuntimeGuards(page);
    const isPhone = (viewport?.width ?? 1440) < 600;

    await page.goto(`/hubs/${SEED_IDS.hubs.housingPolicy}`);
    await expect(page.locator("h1", { hasText: "Housing policy" })).toBeVisible();

    if (isPhone) {
      // A5: Phone (<600px) auto-defaults to Index view
      await expect(page.getByTestId("hub-index-view")).toBeVisible();
      await expect(page.getByText("Municipal Zoning Reform").first()).toBeVisible();
      await expect(page.getByText("Rent-pricing software").first()).toBeVisible();

      // Navigate into Child Hub from Index shelf (FIX #1)
      await page.getByRole("button", { name: /Municipal Zoning Reform/i }).first().click();
      await expect(page).toHaveURL(new RegExp(`/hubs/${SEED_IDS.hubs.municipalZoningReform}`));
      await expect(page.getByRole("heading", { name: "Municipal Zoning Reform" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Housing policy" }).first()).toBeVisible();
      diag.assertClean();
      return;
    }

    // Desktop: defaults to radial SVG Hub Graph
    const canvas = page.getByTestId("hub-graph-canvas");
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute("data-renderer", "svg");

    // 4 subjects rendered with accessible names (A1 + J2)
    for (const subjectName of ["Sen. Calloway", "Rent control", "Tenant law", "Zoning"]) {
      await expect(
        canvas.locator(`[data-node-kind="subject"][aria-label*="${subjectName}"]`)
      ).toBeVisible();
    }

    // Sized threads + multi-subject dual edges on Rent-pricing software
    const rentPricingNode = canvas.locator(
      `[data-node-kind="thread"][data-node-id="${SEED_IDS.threads.rentPricingSoftware}"]`
    );
    await expect(rentPricingNode).toBeVisible();
    await expect(rentPricingNode).toHaveAttribute("aria-label", /Rent-pricing software/i);

    const membershipEdges = canvas.locator(`[data-edge-kind="subject_membership"]`);
    expect(await membershipEdges.count()).toBeGreaterThanOrEqual(6);

    // Dotted compare cross-link between Landlord lobbying <-> Rent-pricing software
    const compareEdge = canvas.locator(`[data-edge-kind="cross_compare"]`).first();
    await expect(compareEdge).toBeVisible();

    // Plain-language symbol key visible on Hub screen (I2)
    await expect(page.getByTestId("hub-graph-side-panel")).toBeVisible();
    const hubSymbolKey = page.getByTestId("hub-graph-symbol-key");
    await expect(hubSymbolKey).toBeVisible();
    await expect(hubSymbolKey).toContainText(/Double ring = child hub/i);
    await expect(hubSymbolKey).toContainText(/Dotted = compare link/i);

    // Double-ring Child Hub portal navigation (FIX #1)
    const portalNode = canvas.locator(
      `[data-node-kind="portal"][data-node-id="${SEED_IDS.hubs.municipalZoningReform}"]`
    );
    await expect(portalNode).toBeVisible();
    await expect(portalNode).toHaveAttribute("aria-label", /Child hub portal: Municipal Zoning Reform/i);
    // Double ring = at least 2 circles inside the portal node
    expect(await portalNode.locator("circle").count()).toBeGreaterThanOrEqual(2);

    await portalNode.click();
    await expect(page).toHaveURL(new RegExp(`/hubs/${SEED_IDS.hubs.municipalZoningReform}`));
    await expect(page.locator("h1", { hasText: "Municipal Zoning Reform" })).toBeVisible();
    // Breadcrumb trail updated with parent hub
    const nav = page.locator("nav[aria-label='Breadcrumb'], [aria-label='Breadcrumb']").first();
    await expect(nav).toContainText("Housing policy");
    await expect(nav).toContainText("Municipal Zoning Reform");

    diag.assertClean();
  });

  test("A2 & J2: Clicking thread opens preview card; Enter opens thread via keyboard", async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 1440) < 600, "Graph keyboard/preview test runs on desktop viewport");
    const diag = attachRuntimeGuards(page);

    await page.goto(`/hubs/${SEED_IDS.hubs.housingPolicy}`);
    const canvas = page.getByTestId("hub-graph-canvas");
    await expect(canvas).toBeVisible();

    const rentPricingNode = canvas.locator(
      `[data-node-kind="thread"][data-node-id="${SEED_IDS.threads.rentPricingSoftware}"]`
    );
    await rentPricingNode.click();

    // Preview card opens showing thread title, count, both subjects (Sen. Calloway & Rent control), quote
    const preview = page.getByTestId("thread-preview-card");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("Rent-pricing software");
    await expect(preview).toContainText("Sen. Calloway");
    await expect(preview).toContainText("Rent control");

    // Focus thread node and press Enter to open thread (A2 + J2)
    await rentPricingNode.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/threads/${SEED_IDS.threads.rentPricingSoftware}`));
    await expect(page.getByRole("heading", { name: "Rent-pricing software" })).toBeVisible();

    diag.assertClean();
  });

  test("A3: Subject fold/unfold persists across reload", async ({ page, viewport }) => {
    test.skip((viewport?.width ?? 1440) < 600, "Graph subject fold test runs on desktop viewport");
    const diag = attachRuntimeGuards(page);

    await page.goto(`/hubs/${SEED_IDS.hubs.housingPolicy}`);
    const canvas = page.getByTestId("hub-graph-canvas");
    await expect(canvas).toBeVisible();

    const callowaySubject = canvas.locator(
      `[data-node-kind="subject"][data-node-id="${SEED_IDS.subjects.senCalloway}"]`
    );
    await expect(callowaySubject).toHaveAttribute("data-folded", "false");

    // Fold subject
    await callowaySubject.click();
    await expect(callowaySubject).toHaveAttribute("data-folded", "true");
    // Wait briefly for PUT /v1/hubs/:id/fold-state & localStorage write
    await page.waitForTimeout(300);

    // Reload and verify folded state persists (A3)
    await page.reload();
    const callowayAfterReload = page
      .getByTestId("hub-graph-canvas")
      .locator(`[data-node-kind="subject"][data-node-id="${SEED_IDS.subjects.senCalloway}"]`);
    await expect(callowayAfterReload).toHaveAttribute("data-folded", "true");

    // Clean up: unfold subject back so subsequent tests start unfolded
    await callowayAfterReload.click();
    await expect(callowayAfterReload).toHaveAttribute("data-folded", "false");
    await page.waitForTimeout(300);

    diag.assertClean();
  });

  test("A4: ?stress=300 switches automatically to Canvas 2D and pans/zooms smoothly", async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 1440) < 600, "Canvas 2D stress benchmark runs on desktop viewport");
    const diag = attachRuntimeGuards(page);

    await page.goto(`/hubs/${SEED_IDS.hubs.housingPolicy}?stress=300`);
    const container = page.getByTestId("hub-graph-canvas");
    await expect(container).toBeVisible();
    await expect(container).toHaveAttribute("data-renderer", "canvas");

    const visibleNodes = Number(await container.getAttribute("data-visible-nodes"));
    expect(visibleNodes).toBeGreaterThanOrEqual(250);

    const htmlCanvas = container.locator("canvas").first();
    await expect(htmlCanvas).toBeVisible();
    const box = await htmlCanvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(300);
    expect(box!.height).toBeGreaterThan(300);

    // Pan via pointer drag and zoom via wheel
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 120, cy + 60, { steps: 6 });
    await page.mouse.up();
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(200);

    diag.assertClean();
  });

  test("A5 & I1: Index view is sortable and supports Light & Dark themes on desktop and phone", async ({
    page,
    viewport,
  }) => {
    const diag = attachRuntimeGuards(page);
    const isPhone = (viewport?.width ?? 1440) < 600;

    await page.goto(`/hubs/${SEED_IDS.hubs.housingPolicy}`);
    await expect(page.locator("h1", { hasText: "Housing policy" })).toBeVisible();

    if (!isPhone) {
      // Desktop: switch from Graph to Index
      await page.getByRole("radio", { name: "Index", exact: true }).click();
    }

    const indexView = page.getByTestId("hub-index-view");
    await expect(indexView).toBeVisible();

    // Test sorting controls (Name, Size, Recent)
    const nameSortBtn = indexView.getByRole("button", { name: /Name/i }).first();
    const sizeSortBtn = indexView.getByRole("button", { name: /Size|Entries/i }).first();
    await nameSortBtn.click();
    await expect(indexView).toHaveAttribute("data-sort", "name");
    await sizeSortBtn.click();
    await expect(indexView).toHaveAttribute("data-sort", "size");

    // Verify Light and Dark themes update tokens cleanly on both viewports
    await setThemeMode(page, "Dark");
    await expect(indexView).toBeVisible();
    await setThemeMode(page, "Light");
    await expect(indexView).toBeVisible();

    diag.assertClean();
  });
});
