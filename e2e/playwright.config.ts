import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const E2E_DATA_FILE = path.join(os.tmpdir(), "common-thread-e2e-data.json");
const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000";
const WEB_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

function resolveCachedChromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const cacheRoot = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
  const candidates = [
    path.join(
      cacheRoot,
      "chromium-1181",
      "chrome-mac",
      "Chromium.app",
      "Contents",
      "MacOS",
      "Chromium"
    ),
    path.join(cacheRoot, "chromium_headless_shell-1181", "chrome-mac", "headless_shell"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

const chromiumExecutablePath = resolveCachedChromiumExecutable();

export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: WEB_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    launchOptions: chromiumExecutablePath
      ? { executablePath: chromiumExecutablePath }
      : undefined,
  },
  projects: [
    {
      name: "desktop",
      use: {
        browserName: "chromium",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "phone",
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: [
    {
      command: `rm -f "${E2E_DATA_FILE}" && HOST=localhost PORT=4000 COMMON_THREAD_DATA_FILE="${E2E_DATA_FILE}" npm --workspace=@common-thread/api run start`,
      cwd: REPO_ROOT,
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
    },
    {
      command: `NEXT_PUBLIC_API_URL="${API_URL}" npm --workspace=@common-thread/web run start -- -H localhost`,
      cwd: REPO_ROOT,
      url: `${WEB_URL}/`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "pipe",
      stderr: "pipe",
    },
  ],
});
