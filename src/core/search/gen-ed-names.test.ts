import { describe, expect, it } from "vitest";
import { genEdNamed } from "./gen-ed-names";

describe("genEdNamed", () => {
  it("knows a gen-ed by its name, as people say it", () => {
    for (const [said, code] of [
      ["natural science lab", "DSNL"],
      ["natural sciences", "DSNS"],
      ["nat sci lab", "DSNL"],
      ["gen ed humanities", "DSHU"],
      ["history gen ed", "DSHS"],
      ["Scholarship in Practice", "DSSP"],
      ["i-series", "SCIS"],
      ["plural societies", "DVUP"],
      ["any cultural competence course", "DVCC"],
    ])
      expect(genEdNamed(said ?? ""), said).toBe(code);
  });

  it("says nothing where it can't tell which, or it isn't one", () => {
    for (const said of [
      "",
      "gen ed",
      "easy gened",
      // Academic, or Professional.
      "writing",
      "history of jazz",
      "zzqx",
      "cmsc999",
    ])
      expect(genEdNamed(said), said).toBeNull();
  });
});
