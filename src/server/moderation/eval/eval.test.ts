// The eval set's promises about the rules, checked in CI without a model.
// The live run is scripts/moderation-eval.ts.
import { describe, expect, it } from "vitest";
import { crossRoomRule, precheck, textFingerprint } from "~/core/moderation";
import { CourseCodeSchema } from "~/core/schema";
import { decisionFor } from "../classify";
import { CHAT_CASE_RULES, CROSS_ROOM_CASES, EVAL_CASES } from "./cases";

describe("moderation eval set", () => {
  it("has unique ids and valid courses", () => {
    const ids = EVAL_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of EVAL_CASES)
      if (c.course) expect(CourseCodeSchema.parse(c.course)).toBe(c.course);
  });

  it("files only chat cases under a chat rule", () => {
    const chat = new Set(
      EVAL_CASES.filter((c) => c.kind === "chat").map((c) => c.id),
    );
    for (const id of Object.keys(CHAT_CASE_RULES))
      expect(chat.has(id), id).toBe(true);
  });

  it("never wants a chat message held: nobody reviews chat by hand", () => {
    for (const c of EVAL_CASES.filter((c) => c.kind === "chat"))
      expect([c.expect, ...(c.accept ?? [])], c.id).not.toContain("hold");
  });

  it.each(EVAL_CASES.map((c) => [c.id, c] as const))(
    "%s: the rules never overreach",
    (_, c) => {
      const byRules = decisionFor(
        c.kind,
        precheck({
          kind: c.kind,
          text: c.text,
          context: { activeAssignments: c.activeAssignments ?? false },
        }),
      );
      if (c.rules) expect(byRules).toBe(c.rules);
      // Whatever the rules decide must be acceptable for the case: they may
      // leave a problem to the models, but never hold or remove good text.
      const acceptable = [c.expect, ...(c.accept ?? [])];
      if (byRules !== "publish") expect(acceptable).toContain(byRules);
    },
  );
});

describe("the spam guard's cases", () => {
  const NOW = Date.UTC(2027, 1, 3, 15);
  it.each(CROSS_ROOM_CASES.map((c) => [c.id, c] as const))("%s", (_, c) => {
    const earlier = c.earlier.map((s) => ({
      course: s.course,
      fingerprint: textFingerprint(s.text),
      at: NOW - s.minutesAgo * 60_000,
    }));
    const current = {
      course: c.current.course,
      fingerprint: textFingerprint(c.current.text),
      at: NOW,
    };
    expect(crossRoomRule(current, earlier, NOW)).toBe(c.expect);
  });
});
