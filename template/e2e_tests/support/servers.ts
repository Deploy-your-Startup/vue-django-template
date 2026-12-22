import type { PlaywrightTestConfig } from "@playwright/test";

export type Server = {
  command: string;
  url: string;
  env?: Record<string, string>;
};

/** One Playwright `webServer` that starts all given servers at the same time. */
export function startTogether(
  servers: Server[],
): PlaywrightTestConfig["webServer"] {
  return {
    command: "node scripts/start-servers.mjs",
    env: { E2E_SERVERS: JSON.stringify(servers) },
    wait: { stdout: /All E2E servers are ready/ },
    // SIGTERM lets the backend save its coverage data and the frontends remove their copies.
    gracefulShutdown: { signal: "SIGTERM", timeout: 20000 },
    timeout: 300000,
  };
}
