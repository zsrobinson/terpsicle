import { build, type Rolldown } from "vite";
import { describe, expect, it } from "vitest";
import { ROOT } from "./lib/source-files";
import { markPure, pureSchemas } from "./pure-schemas";

describe("markPure", () => {
  it("marks what a constant is made from, exported or not", () => {
    expect(markPure("const a = z.string();\nexport const b = a.max(2);")).toBe(
      "const a = /* @__PURE__ */ (() => (z.string()))();\n" +
        "export const b = /* @__PURE__ */ (() => (a.max(2)))();",
    );
  });

  it("leaves the rest alone", () => {
    const code = [
      "export const MAX = 5;",
      "export const same = (x) => x;",
      "export function f() {",
      "  const inner = z.string();",
      "  return inner;",
      "}",
      "let n = z.number();",
    ].join("\n");
    expect(markPure(code)).toBe(code);
  });
});

describe("a browser build that needs one schema", () => {
  it("leaves the rest of its file out", async () => {
    const entry = "virtual:entry";
    const result = (await build({
      root: ROOT,
      configFile: false,
      logLevel: "error",
      resolve: { tsconfigPaths: true },
      plugins: [
        pureSchemas(),
        {
          name: "entry",
          resolveId: (id) => (id === entry ? `\0${entry}` : undefined),
          load: (id) =>
            id === `\0${entry}`
              ? `import { RoomIdSchema } from "${ROOT}/src/core/schema/chat.ts";
                 console.log(RoomIdSchema);`
              : undefined,
        },
      ],
      build: {
        write: false,
        minify: false,
        rolldownOptions: { input: entry, external: ["zod"] },
      },
    })) as Rolldown.RolldownOutput;
    const { code } = result.output[0];
    expect(code).toContain("Expected a room id");
    // Made from another schema, in the same file and in the next.
    expect(code).not.toContain("ChatMessageSchema");
    expect(code).not.toContain("Expected a course code");
  }, 30_000);
});
