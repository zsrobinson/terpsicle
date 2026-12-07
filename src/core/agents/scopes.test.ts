import { describe, expect, it } from "vitest";
import {
  AGENT_SCOPES,
  covers,
  isAgentScope,
  knownScopes,
  SCOPE_WORDS,
  scopeList,
  stepUpScopes,
} from "./scopes";

describe("agent scopes", () => {
  it("keeps only the scopes we grant, once, in our order", () => {
    expect(knownScopes(["alerts", "mcp:admin", "read", "alerts"])).toEqual([
      "read",
      "alerts",
    ]);
    expect(isAgentScope("todo:write")).toBe(true);
    expect(isAgentScope("offline_access")).toBe(false);
  });

  it("covers a tool only when every scope it needs was granted", () => {
    expect(covers(["read", "alerts"], ["alerts"])).toBe(true);
    expect(covers(["read"], ["todo:write"])).toBe(false);
    expect(covers([], [])).toBe(true);
  });

  it("steps up to what's held plus what's missing, read always in", () => {
    expect(stepUpScopes(["todo:write"], ["alerts"])).toEqual([
      "read",
      "todo:write",
      "alerts",
    ]);
  });

  it("names scopes in plain words", () => {
    expect(scopeList(["read", "todo:write", "alerts"])).toBe(
      "Read, Todo and Seat alerts",
    );
    expect(scopeList(["read"])).toBe("Read");
    expect(scopeList([])).toBe("Nothing");
    // The read scope promises what it never shows.
    expect(SCOPE_WORDS.read).toMatch(/never your grades/);
    expect(Object.keys(SCOPE_WORDS)).toEqual([...AGENT_SCOPES]);
  });
});
