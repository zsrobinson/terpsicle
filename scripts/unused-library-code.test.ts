import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isTestFile, ROOT, sourceFiles } from "./lib/source-files";
import { applyRule, RULES, type Rule } from "./unused-library-code";

/** Each rule's file, as installed (pnpm keeps a package's own beside it). */
const FILES = [
  path.join(ROOT, "node_modules/zod/v4/classic/schemas.js"),
  path.join(
    realpathSync(path.join(ROOT, "node_modules/@tanstack/react-start")),
    "../start-client-core/dist/esm/client-rpc/createClientRpc.js",
  ),
];
const fileOf = (rule: Rule) => {
  const file = FILES.find((f) => rule.file.test(f));
  if (!file) throw new Error(`No installed file for ${rule.file}`);
  return readFileSync(file, "utf8");
};

describe.each(RULES)("$file", (rule) => {
  it("still fits the installed version", () => {
    const code = fileOf(rule);
    for (const { find } of rule.edits)
      expect(code.match(find)?.length ?? 0, String(find)).toBeGreaterThan(0);
  });
});

it("leaves nothing of what's cut", () => {
  const cut = RULES.map((rule) => applyRule(rule, fileOf(rule))).join("\n");
  expect(cut).not.toMatch(/processors\.\w+Processor/);
  expect(cut).not.toContain("to-json-schema.js");
  expect(cut).not.toContain("serverFnFetcher.js");
});

describe("our own code", () => {
  it("uses nothing that's left out of the browser's build", () => {
    const uses = sourceFiles(
      (f) =>
        /\.tsx?$/.test(f) &&
        !isTestFile(f) &&
        // The browser has the server's `fns`, and nothing else of it.
        (!f.startsWith("src/server/") || f.startsWith("src/server/fns/")),
    )
      .filter(({ text }) => /\bcreateServerFn\(|\btoJSONSchema\(/.test(text))
      .map(({ rel }) => rel);
    expect(uses).toEqual([]);
  });
});
