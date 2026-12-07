import { describe, expect, it } from "vitest";
import { SEAT_WATCH_TOOLS } from "../../alerts/agent-tools";
import { ROUTES } from "../../api/router";
import { AGENT_EXCLUSIONS } from "./ledger";
import { PLAN_WRITE_TOOLS } from "./plan-writes";
import { ACCOUNT_TOOLS } from "./tools";

// The parity ledger (docs/MCP.md, "Signed-in server"): every signed-in
// route is a tool or a written exclusion, so a new one can't skip the
// question.

const SEAT_WATCH_ROUTES: Record<string, string> = {
  umd_watch_section: "alerts/watch",
  umd_unwatch_section: "alerts/unwatch",
  umd_list_watches: "alerts/list",
};

const covered = new Set([
  ...[...ACCOUNT_TOOLS, ...PLAN_WRITE_TOOLS].flatMap((t) => t.routes),
  ...SEAT_WATCH_TOOLS.map((t) => SEAT_WATCH_ROUTES[t.name] ?? ""),
]);

const signedIn = Object.entries(ROUTES)
  .filter(([, r]) => r.auth === "user")
  .map(([name]) => name);

describe("the signed-in MCP server's parity ledger", () => {
  it("maps every signed-in route to a tool or a written reason", () => {
    const missing = signedIn.filter(
      (name) => !covered.has(name) && !(name in AGENT_EXCLUSIONS),
    );
    expect(missing, "routes with no tool and no exclusion").toEqual([]);
  });

  it("names only real signed-in routes, each once", () => {
    for (const name of [...covered, ...Object.keys(AGENT_EXCLUSIONS)])
      expect(signedIn, name).toContain(name);
    const both = [...covered].filter((name) => name in AGENT_EXCLUSIONS);
    expect(both, "a route both covered and excluded").toEqual([]);
    for (const reason of Object.values(AGENT_EXCLUSIONS))
      expect(reason.length).toBeGreaterThan(10);
  });

  it("never offers an admin route", () => {
    const admin = Object.entries(ROUTES)
      .filter(([, r]) => r.auth === "admin")
      .map(([name]) => name);
    expect([...covered].filter((n) => admin.includes(n))).toEqual([]);
  });
});
