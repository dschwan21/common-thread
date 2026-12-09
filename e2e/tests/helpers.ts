import { expect, type Page } from "@playwright/test";

export const API_BASE = process.env.E2E_API_URL ?? "http://localhost:4000";

export interface RuntimeDiagnostics {
  pageErrors: string[];
  consoleErrors: string[];
  serverErrors: string[];
  assertClean: () => void;
}

/**
 * Attaches listeners for uncaught page errors, console.error calls (including React hydration errors),
 * and HTTP >= 500 responses. Call `diag.assertClean()` at the end of every test.
 */
export function attachRuntimeGuards(
  page: Page,
  options: { allowExpected4xx?: boolean } = {}
): RuntimeDiagnostics {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (err) => {
    pageErrors.push(err.message || String(err));
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      const locUrl = msg.location()?.url ?? "";
      // Anonymous session check GET /v1/me legitimately returns 401 and is handled by AuthProvider
      if (
        text.includes("status of 401") &&
        (locUrl.includes("/v1/me") || locUrl === "" || locUrl.includes("localhost:4000"))
      ) {
        return;
      }
      if (
        options.allowExpected4xx &&
        (text.includes("status of 400") ||
          text.includes("status of 422") ||
          text.includes("status of 404") ||
          text.includes("status of 403") ||
          text.includes("status of 401"))
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    } else if (res.status() === 404 && !options.allowExpected4xx) {
      serverErrors.push(`404 ${res.request().method()} ${res.url()}`);
    }
  });

  return {
    pageErrors,
    consoleErrors,
    serverErrors,
    assertClean() {
      expect(pageErrors, `Uncaught page errors:\n${pageErrors.join("\n")}`).toEqual([]);
      expect(consoleErrors, `Console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
      expect(serverErrors, `HTTP 5xx responses:\n${serverErrors.join("\n")}`).toEqual([]);
    },
  };
}

/**
 * Sign in via the dev-login API inside the browser context so the HTTP-only session cookie
 * is stored on localhost:4000 and shared across subsequent API calls.
 */
export async function devLoginAs(
  page: Page,
  handle: "maya" | "contributor" | "elena" | "sam" | "reader"
): Promise<{ user: { id: string; handle: string }; token: string }> {
  if (page.url() === "about:blank") {
    await page.goto("/");
  }
  const result = await page.evaluate(
    async ({ apiBase, account }) => {
      const res = await fetch(`${apiBase}/v1/auth/dev-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ handle: account }),
      });
      const text = await res.text();
      return { ok: res.ok, status: res.status, text };
    },
    { apiBase: API_BASE, account: handle }
  );
  expect(result.ok, `devLoginAs(${handle}) failed: ${result.status} ${result.text}`).toBe(true);
  return JSON.parse(result.text) as { user: { id: string; handle: string }; token: string };
}

/**
 * Log out inside the browser context.
 */
export async function devLogout(page: Page): Promise<void> {
  if (page.url() === "about:blank") {
    await page.goto("/");
  }
  await page.evaluate(async (apiBase) => {
    await fetch(`${apiBase}/v1/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
  }, API_BASE);
}

/**
 * Switch Light / Dark theme via the header segmented control and verify `<html data-theme>`.
 */
export async function setThemeMode(page: Page, mode: "Light" | "Dark"): Promise<void> {
  const radio = page.getByRole("radio", { name: mode, exact: true }).first();
  await expect(radio).toBeVisible();
  await radio.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", mode.toLowerCase());
}
