import { globSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseSync } from "vite";
import { describe, expect, it } from "vitest";
import { namesRead, PACKAGES, requireOnlyUsed } from "./only-used-exports";

const SDK = path.dirname(realpathSync("node_modules/posthog-js/package.json"));
const nextTo = (name: string) => realpathSync(path.join(SDK, "..", name));
const CORE = nextTo("@posthog/core");

const read = (file: string) => readFileSync(file, "utf8");

describe("namesRead", () => {
  it("lists what's read, however many times it's required", () => {
    const code = `var core_1 = require("fflate");
const core_2 = require("fflate");
(0, core_1.b)(core_2.a, core_1.b);`;
    expect(namesRead(code, "fflate")).toEqual(["a", "b"]);
    expect(requireOnlyUsed(code)).not.toContain('require("fflate")');
  });

  it("gives up when the whole module is passed on", () => {
    for (const rest of [
      "use(core_1);",
      "exports.x = core_1;",
      "core_1[name];",
    ]) {
      const code = `var core_1 = require("fflate");\ncore_1.a();\n${rest}`;
      expect(namesRead(code, "fflate")).toBeNull();
      expect(requireOnlyUsed(code)).toBe(code);
    }
    expect(
      namesRead('__exportStar(require("fflate"), exports);', "fflate"),
    ).toBeNull();
  });
});

describe("PostHog's installed SDK", () => {
  // The session recorder is never bundled: src/lib/posthog-client.ts.
  const files = [
    ...globSync(`${SDK}/lib/src/**/*.js`).filter(
      (f) => !/replay|recorder/.test(f),
    ),
    ...globSync(`${nextTo("@posthog/browser-common")}/dist/**/*.js`),
  ];

  it.each(PACKAGES)("reads names %s has, one by one", async (source) => {
    const users = files.filter((f) => read(f).includes(`require("${source}")`));
    expect(users.length).toBeGreaterThan(0);
    const from = source.startsWith("@posthog/core") ? CORE : SDK;
    const exported = createRequire(path.join(from, "package.json"))(
      source.startsWith("@posthog/core")
        ? `./dist${source.slice(13)}/index.js`
        : source,
    ) as Record<string, unknown>;
    for (const file of users) {
      const names = namesRead(read(file), source);
      expect(names, file).not.toBeNull();
      for (const name of names ?? [])
        expect(exported, file).toHaveProperty(name);
    }
  });

  it("has a core whose modules do nothing on import", () => {
    const modules = globSync(`${CORE}/dist/**/*.mjs`).filter(
      (f) => !f.includes("testing"),
    );
    expect(modules.length).toBeGreaterThan(50);
    for (const file of modules) {
      const running = parseSync(file, read(file)).program.body.filter((node) =>
        /^(Expression|If|For|While|Do|Try|Switch|Block)/.test(node.type),
      );
      expect(running, file).toEqual([]);
    }
  });
});
