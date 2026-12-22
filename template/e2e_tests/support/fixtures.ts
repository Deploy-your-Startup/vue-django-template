import { test as base } from "@playwright/test";
import { backendPort, frontendPort, proxyPort, oidcPort } from "./config";
import { measureFrontend } from "./coverage";
import { READ_ONLY_PROJECT, resetDatabase, stopResetter } from "./seed";

const origins = process.env.E2E_BASE_URL
  ? [new URL(process.env.E2E_BASE_URL).origin]
  : [backendPort, frontendPort, proxyPort, oidcPort].flatMap((port) => [
      `http://localhost:${port}`,
      `http://127.0.0.1:${port}`,
    ]);

export const test = base.extend<{ cleanDatabase: void }, { resetter: void }>({
  resetter: [
    async ({}, use) => {
      await use();
      stopResetter();
    },
    { scope: "worker", auto: true },
  ],
  cleanDatabase: [
    async ({}, use, info) => {
      if (!process.env.E2E_BASE_URL && info.project.name !== READ_ONLY_PROJECT)
        await resetDatabase();
      await use();
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return origins.includes(url.origin) || url.protocol === "data:"
        ? route.continue()
        : route.abort();
    });
    await measureFrontend(page, () => use(page));
  },
});
export { expect } from "@playwright/test";
