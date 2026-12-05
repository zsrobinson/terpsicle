// The ELMS feed link is a secret (docs/V3.md §5.1), and the feed fetcher's
// request to Canvas has it in its URL. Workers tracing records every fetch
// span's `url.full` and `url.path`, so turning it on would keep each
// student's link in Cloudflare for a week. Logs (on) record only the
// requests we receive, and the link never travels in those
// (src/features/todo/feed-link.test.tsx, src/server/todo/never-log.test.ts).
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";

describe("Cloudflare observability", () => {
  it.each(["wrangler.jsonc", "wrangler.preview-d1.jsonc"])(
    "%s keeps tracing off, which would record each ELMS feed link",
    (config) => {
      const read = unstable_readConfig({ config });
      expect(read.observability?.traces?.enabled ?? false).toBe(false);
    },
  );
});
