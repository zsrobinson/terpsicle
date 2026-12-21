import { expect, it } from "vitest";
import { testedHere } from "./check-changed";

it("runs the tests that reach a changed file, but leaves CI what would run them all", () => {
  expect(
    testedHere([
      "src/core/time.ts",
      "src/styles.css",
      "docs/TESTING.md",
      ".github/workflows/ci.yml",
      "package.json",
      "vitest.config.ts",
      "src/lib/test-setup.ts",
    ]),
  ).toEqual({
    related: ["src/core/time.ts", "src/styles.css"],
    leftToCi: ["package.json", "vitest.config.ts", "src/lib/test-setup.ts"],
  });
});
