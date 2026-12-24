import { expect, test } from "@playwright/test";

// Offline, the service worker tells which build a kept page is from by the
// scripts its import map names (src/server/service-worker.ts). A script it
// keeps that the page doesn't name would make every page look like another
// build's.
test("a page names every script the service worker keeps for its build", async ({
  request,
}) => {
  const worker = await (await request.get("/sw.js")).text();
  const page = await (await request.get("/schedule")).text();
  const kept = worker.match(/\/assets\/[\w.-]+\.js/g) ?? [];
  expect(kept.length).toBeGreaterThan(10);
  expect(kept.filter((file) => !page.includes(file))).toEqual([]);
});
