import { test, expect } from "@playwright/test";
import { attachRuntimeGuards } from "./helpers.js";

test.describe("Common Thread smoke", () => {
  test("renders seeded home shell cleanly with zero runtime errors", async ({ page }) => {
    const diag = attachRuntimeGuards(page);
    await page.goto("/");
    await expect(page.getByRole("link", { name: /Common Thread/i }).first()).toBeVisible();
    await expect(page.getByText(/Housing policy/i).first()).toBeVisible();
    diag.assertClean();
  });
});
