import { defineConfig, devices } from "@playwright/test";
import {
  backendPort,
  frontendPort,
  proxyPort,
  oidcPort,
  databaseName,
  DB_PORT,
  project,
  extraWebServers,
} from "./support/config";
import { startTogether } from "./support/servers";
import { READ_ONLY_PROJECT } from "./support/seed";
import { privacyProjects, privacyServers } from "./privacy.config";

// Every spec in tests/ shares one database and runs serially, unless the project
// lists it as neither writing nor asserting on stored data.
const readOnlySpecs = project.readOnlySpecs ?? [];

if (process.env.E2E_BASE_URL && project.allowLiveSmoke === false) {
  throw new Error(
    "This project's browser tests write data; live smoke mode is disabled.",
  );
}
export default defineConfig({
  globalSetup: "./support/global-setup.ts",
  globalTeardown: "./support/global-teardown.ts",
  fullyParallel: true,
  // Containers render without a GPU; parallel browsers would starve animations.
  workers: process.env.CI ? 1 : undefined,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  timeout: 30000,
  expect: { timeout: 10000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_BASE_URL || `http://localhost:${frontendPort}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      testDir: "./tests",
      testIgnore: readOnlySpecs,
      workers: 1,
    },
    ...(readOnlySpecs.length
      ? [
          {
            name: READ_ONLY_PROJECT,
            testDir: "./tests",
            testMatch: readOnlySpecs,
          },
        ]
      : []),
    ...(process.env.E2E_BASE_URL ? [] : privacyProjects),
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        startTogether([
          {
            command: `cd ../backend && ./make.sh run_dev --port ${backendPort} --reload false --flush true --coverage ${process.env.STARTUP_COVERAGE === "true"}`,
            url: `http://127.0.0.1:${backendPort}${project.backendHealthPath}`,
            env: {
              // Never inherit the development database: this server flushes it.
              ...(process.env.E2E_DATABASE_URL
                ? { DATABASE_URL: process.env.E2E_DATABASE_URL }
                : {}),
              LOCAL_DB_NAME: databaseName.replaceAll("-", "_"),
              POSTGRES_PORT: DB_PORT,
            },
          },
          {
            command:
              process.env.E2E_CONTAINER === "true"
                ? "node scripts/container-auth.ts"
                : "./scripts/start-auth-stack.sh",
            url: `http://localhost:${proxyPort}/ping`,
            env: {
              AUTH_COMPOSE_PROJECT: `${databaseName}_auth`,
              MOCK_PROXY_PORT: String(proxyPort),
              OIDC_PORT: String(oidcPort),
              BACKEND_PORT: String(backendPort),
              PROXY_PUBLIC_ORIGIN: `http://localhost:${frontendPort}`,
              PROXY_WHITELIST_DOMAIN: `localhost:${frontendPort}`,
            },
          },
          ...privacyServers,
          {
            command: "node scripts/frontend-server.mjs",
            url: `http://localhost:${frontendPort}`,
            env: {
              FRONTEND_PORT: String(frontendPort),
              OAUTH2_PROXY_URL: `http://localhost:${proxyPort}`,
              BACKEND_SERVICE_URL: project.frontendThroughProxy
                ? `http://localhost:${proxyPort}`
                : `http://127.0.0.1:${backendPort}`,
            },
          },
        ]),
        ...[extraWebServers ?? []].flat(),
      ],
});
