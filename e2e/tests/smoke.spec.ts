import { test, expect } from "@playwright/test";

test.describe("Common Thread smoke", () => {
  test.skip("renders seeded home shell when servers are running", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Common Thread/i })).toBeVisible();
  });
});
