import { expect, test } from "@playwright/test";
import {
  ManifestSchema,
  MODERATION_STATUS_KEY,
  ModerationLivenessSchema,
  manifestKey,
  TERMS_KEY,
  TermsFileSchema,
} from "../../src/core/schema";

// Runs in monitoring only: an upstream outage shouldn't block a code fix.
test("active terms have recent catalog and seats crawls", async ({
  request,
}) => {
  const response = await request.get(`/data/${TERMS_KEY}`);
  expect(response.ok()).toBe(true);
  const { terms } = TermsFileSchema.parse(await response.json());
  const active = terms.filter((term) => term.status === "active");
  expect(active.length).toBeGreaterThan(0);
  const now = Date.now();
  for (const term of active) {
    await test.step(term.name, async () => {
      const response = await request.get(`/data/${manifestKey(term.id)}`);
      expect(response.ok()).toBe(true);
      const manifest = ManifestSchema.parse(await response.json());
      expect(
        now - Date.parse(manifest.catalogCrawledAt),
        "catalog crawl age",
      ).toBeLessThan(36 * 60 * 60 * 1000);
      expect(manifest.seats, "seats have been fetched").not.toBeNull();
      const seatsAge = now - Date.parse(manifest.seats?.fetchedAt ?? "");
      expect(seatsAge, "seats fetch age").toBeLessThan(60 * 60 * 1000);
      expect(seatsAge, "fetch time is not in the future").toBeGreaterThan(
        -5 * 60 * 1000,
      );
    });
  }
});

// A model Workers AI retires would leave chat on its rules and reviews
// waiting, quietly: the moderation job asks each one a question daily (and
// hourly while one isn't answering) and publishes whether it answered
// (src/server/moderation/liveness.ts).
test("moderation's models answered their daily check", async ({ request }) => {
  const response = await request.get(`/data/${MODERATION_STATUS_KEY}`);
  expect(response.ok(), "the daily job published a check").toBe(true);
  const status = ModerationLivenessSchema.parse(await response.json());
  expect(
    Date.now() - Date.parse(status.checkedAt),
    "check age (one a day)",
  ).toBeLessThan(30 * 60 * 60 * 1000);
  expect(status.models.map((m) => m.role).sort()).toEqual([
    "chat",
    "guard",
    "review",
  ]);
  for (const m of status.models)
    expect(m.ok, `${m.role} model ${m.model}: ${m.failure ?? "ok"}`).toBe(true);
});
