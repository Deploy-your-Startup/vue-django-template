import { defineConfig, devices } from "@playwright/test";
import { privacyPort } from "./support/config";
import { startTogether } from "./support/servers";

// Consent and legal scenarios per policy state, against the frontend alone. They run
// without Docker (`test_privacy`), and playwright.config.ts includes them in the
// complete run. Only scenarios that expect something different there run in every state.
const ports = {
  consent: privacyPort,
  draft: privacyPort + 1,
  off: privacyPort + 2,
};
const states = Object.keys(ports) as (keyof typeof ports)[];
const url = (state: keyof typeof ports) => `http://localhost:${ports[state]}`;

export const privacyProjects = states.map((state) => ({
  name: state,
  testDir: "./privacy-tests",
  ...(state === "consent" ? {} : { grep: /@every-state/ }),
  use: { baseURL: url(state) },
}));

export const privacyServers = states.map((state) => ({
  command: "node scripts/frontend-server.mjs",
  url: url(state),
  env: { FRONTEND_PORT: String(ports[state]), POLICY_STATE: state },
}));

export default defineConfig({
  outputDir: "privacy-test-results",
  fullyParallel: true,
  // Containers render without a GPU; parallel browsers would starve animations.
  workers: process.env.CI ? 1 : undefined,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30000,
  use: { ...devices["Desktop Chrome"], screenshot: "only-on-failure" },
  projects: privacyProjects,
  webServer: startTogether(privacyServers),
});
