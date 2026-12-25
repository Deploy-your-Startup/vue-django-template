import { test, expect } from "../support/fixtures";

const scriptUrl = "https://kpis.example.test/script.js";
const websiteId = "8d92b4ec-9a6a-4c50-85e4-b6ea4048f3f8";

test("keeps unreviewed analytics disabled across navigation", async ({
  page,
}) => {
  // GIVEN public runtime configuration and a local tracking service stand-in.
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.KPIS_SCRIPT_URL=${JSON.stringify(scriptUrl)};window.KPIS_WEBSITE_ID=${JSON.stringify(websiteId)};`,
    }),
  );
  let requests = 0;
  await page.route(scriptUrl, (route) => {
    requests += 1;
    return route.fulfill({ contentType: "application/javascript", body: "" });
  });
  // WHEN a visitor opens the page.
  await page.goto("/");
  // THEN no tracker loads and project actions retain their event metadata.
  const tracker = page.locator("script[data-website-id]");
  await expect(tracker).toHaveCount(0);
  const project = page.locator("#projects a").first();
  await expect(project).toHaveAttribute("data-umami-event", "cta_click");
  // WHEN navigating within the SPA.
  await project.click();
  // THEN navigation does not bypass consent.
  await expect(tracker).toHaveCount(0);
  expect(requests).toBe(0);
});
