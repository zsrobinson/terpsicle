import { describe, expect, it } from "vitest";
import { systemUiProblem } from "./system-ui";

const started = { bootCompleted: "1\n", systemUiPid: "1234\n", insetTop: 0 };

describe("systemUiProblem", () => {
  it("passes a started emulator", () => {
    expect(systemUiProblem(started)).toBeNull();
  });

  it("names a boot that hasn't finished", () => {
    expect(systemUiProblem({ ...started, bootCompleted: "" })).toMatch(
      /hasn't finished booting/,
    );
  });

  it("names a missing SystemUI", () => {
    expect(systemUiProblem({ ...started, systemUiPid: "" })).toMatch(
      /SystemUI isn't running/,
    );
  });

  it("names a status bar that isn't drawn, as run 51016410562's", () => {
    expect(systemUiProblem({ ...started, insetTop: 24 })).toMatch(
      /24px top inset/,
    );
  });
});
