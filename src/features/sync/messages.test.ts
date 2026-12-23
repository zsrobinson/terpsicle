import { describe, expect, it } from "vitest";
import type { SyncNotice } from "./engine";
import { onlySaved, syncToast } from "./messages";

const firstSignIn = (
  over: Partial<Extract<SyncNotice, { kind: "first-sign-in" }>> = {},
): SyncNotice => ({
  kind: "first-sign-in",
  reset: false,
  uploaded: 0,
  fromAccount: 0,
  fourYear: { uploaded: 0, fromAccount: 0, open: null },
  renamed: [],
  copies: [],
  ...over,
});

describe("syncToast", () => {
  it("says what the first sign-in did, in plain words", () => {
    expect(syncToast(firstSignIn({ uploaded: 2 }))).toEqual({
      title: "Your 2 schedules are saved to your account",
    });
    expect(syncToast(firstSignIn({ uploaded: 1, fromAccount: 3 }))).toEqual({
      title: "Your schedule is saved to your account",
      description: "Your account's 3 other schedules are on this device too.",
    });
    // Only the account's arriving changes nothing worth saying (review
    // rounds 21 and 22): what came is on the page.
    expect(syncToast(firstSignIn({ fromAccount: 1 }))).toBeNull();
    expect(syncToast(firstSignIn({ fromAccount: 7 }))).toBeNull();
    expect(syncToast(firstSignIn({ uploaded: 3, fromAccount: 1 }))).toEqual({
      title: "Your 3 schedules are saved to your account",
      description: "Your account's other schedule is on this device too.",
    });
    expect(
      syncToast(
        firstSignIn({
          uploaded: 1,
          renamed: [{ from: "Schedule A", to: "Schedule A (copy)" }],
        }),
      ),
    ).toEqual({
      // One story: what was saved, under what name, and why (QA P4).
      title: "Schedule A from this device is saved as Schedule A (copy)",
      description: "Your account already had one by that name.",
    });
    expect(
      syncToast(
        firstSignIn({
          uploaded: 0,
          fromAccount: 1,
          copies: [
            { from: "Schedule A", to: "Schedule A (copy)" },
            { from: "Schedule B", to: "Schedule B (copy)" },
          ],
        }),
      ),
    ).toEqual({
      title:
        "Schedule A from this device is saved as Schedule A (copy) (and 1 more the same way)",
      description:
        "Your account had a different version, and you have both now. Your account's other schedule is on this device too.",
    });
  });

  it("counts plans and four-year plans together", () => {
    const both = (plans: number, fourYear: number) =>
      firstSignIn({
        uploaded: plans,
        fourYear: { uploaded: fourYear, fromAccount: 0, open: null },
      });
    expect(syncToast(both(3, 1))?.title).toBe(
      "Your 3 schedules and your four-year plan are saved to your account",
    );
    expect(syncToast(both(1, 2))?.title).toBe(
      "Your schedule and your 2 four-year plans are saved to your account",
    );
    expect(syncToast(both(0, 1))?.title).toBe(
      "Your four-year plan is saved to your account",
    );
    expect(
      syncToast(
        firstSignIn({
          uploaded: 1,
          fromAccount: 2,
          fourYear: { uploaded: 0, fromAccount: 1, open: null },
        }),
      )?.description,
    ).toBe(
      "Your account's 2 other schedules and its four-year plan are on this device too.",
    );
    expect(
      syncToast(
        firstSignIn({ fourYear: { uploaded: 0, fromAccount: 1, open: null } }),
      ),
    ).toBeNull();
    expect(
      syncToast(
        firstSignIn({
          fourYear: { uploaded: 1, fromAccount: 0, open: null },
          renamed: [{ from: "My plan", to: "My plan (copy)" }],
        }),
      ),
    ).toEqual({
      title: "My plan from this device is saved as My plan (copy)",
      description: "Your account already had one by that name.",
    });
  });

  it("says the account's four-year plan is the one open (QA P4)", () => {
    // A second device: its own "My plan" is kept as a copy, and Plan opens
    // the account's.
    expect(
      syncToast(
        firstSignIn({
          fourYear: {
            uploaded: 1,
            fromAccount: 1,
            open: { id: "fy_account", name: "My plan" },
          },
          renamed: [{ from: "My plan", to: "My plan (copy)" }],
        }),
      ),
    ).toEqual({
      title: "My plan from this device is saved as My plan (copy)",
      description:
        "Your account already had one by that name. My plan from your account is open.",
    });
    // Nothing of this device's was open: the account's is simply here.
    expect(
      syncToast(
        firstSignIn({
          fourYear: {
            uploaded: 0,
            fromAccount: 1,
            open: { id: "fy_account", name: "CS major" },
          },
        }),
      ),
    ).toBeNull();
    // This device's went up under its own name; the account's is open.
    expect(
      syncToast(
        firstSignIn({
          fourYear: {
            uploaded: 1,
            fromAccount: 1,
            open: { id: "fy_account", name: "CS major" },
          },
        }),
      ),
    ).toEqual({
      title: "Your four-year plan is saved to your account",
      description: "CS major from your account is open.",
    });
  });

  it("stays quiet when there's nothing to say", () => {
    expect(syncToast(firstSignIn())).toBeNull();
    expect(syncToast(firstSignIn({ reset: true, uploaded: 2 }))).toBeNull();
  });

  it("names both versions after a conflict", () => {
    expect(
      syncToast({
        kind: "conflict-copy",
        from: "Schedule A",
        to: "Schedule A (copy)",
      }),
    ).toEqual({
      title: "Your changes are kept as Schedule A (copy)",
      description:
        "Schedule A changed on another device too, so you have both versions.",
    });
  });

  it("says when the account is full", () => {
    expect(syncToast({ kind: "too-many-plans", doc: "plan" })?.title).toBe(
      "Your account is full",
    );
    expect(syncToast({ kind: "too-many-plans", doc: "four-year" })).toEqual({
      title: "You have 20 four-year plans",
      description:
        "Delete one to make another. Until then, new ones stay on this device.",
    });
  });
});

describe("onlySaved", () => {
  it("is a plain upload; a new name, a copy or a swapped plan is news", () => {
    expect(onlySaved(firstSignIn({ uploaded: 3, fromAccount: 1 }))).toBe(true);
    const clash = [{ from: "Schedule A", to: "Schedule A (copy)" }];
    expect(onlySaved(firstSignIn({ uploaded: 1, renamed: clash }))).toBe(false);
    expect(onlySaved(firstSignIn({ copies: clash }))).toBe(false);
    expect(
      onlySaved(
        firstSignIn({
          fourYear: {
            uploaded: 1,
            fromAccount: 1,
            open: { id: "fy_1", name: "My plan" },
          },
        }),
      ),
    ).toBe(false);
    expect(
      onlySaved({
        kind: "conflict-copy",
        doc: "plan",
        from: "Schedule A",
        to: "Schedule A (copy)",
      } as SyncNotice),
    ).toBe(false);
  });
});
