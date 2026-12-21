import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { ROOT } from "./lib/source-files";

// CLAUDE.md and docs/AUTH.md: only the API route table's `auth` field and
// src/server/auth read the session cookie. Everything else asks them.
it("nothing outside src/server/auth reads the session cookie", () => {
  const src = path.join(ROOT, "src");
  const readers = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => !file.startsWith("server/auth/"))
    .filter((file) =>
      /\bimport\b[^;]*\b(SESSION_COOKIE|hasSessionCookie)\b/.test(
        readFileSync(path.join(src, file), "utf8"),
      ),
    );
  expect(readers).toEqual([]);
});
