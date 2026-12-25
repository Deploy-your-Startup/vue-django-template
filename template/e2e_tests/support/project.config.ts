import type { PlaywrightTestConfig } from "@playwright/test";

// Project-owned settings. Keep orchestration in the template's shared harness.
export const project = {
  backendHealthPath: "/api/health",
  frontendThroughProxy: false,
  allowLiveSmoke: true,
  // Specs that neither write nor assert on stored data run in parallel.
  readOnlySpecs: ["auth.spec.ts", "health.spec.ts", "kpis.spec.ts"],
};
export const extraWebServers: PlaywrightTestConfig["webServer"] = [];
