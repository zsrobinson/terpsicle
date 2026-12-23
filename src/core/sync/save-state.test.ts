import { describe, expect, it } from "vitest";
import { type SaveInput, saveAnnouncement, saveState } from "./save-state";

// The save dot's words and shapes (docs/PRODUCT-MODEL.md §6.1): three
// shapes, a sentence each, and what a screen reader hears as it changes.

const NOW = Date.parse("2026-12-07T15:00:00.000Z");
const MIN = 60_000;

const base: SaveInput = {
  account: "signed-in",
  sync: "saved",
  online: true,
  savedAt: NOW - 2 * MIN,
  now: NOW,
};

describe("saveState", () => {
  it("is a filled dot once the account has it, with when", () => {
    const state = saveState(base);
    expect(state.shape).toBe("saved");
    expect(state.line).toBe("Saved to your account · 2 minutes ago");
    expect(state.action).toBeNull();
  });

  it("leaves out the time it doesn't know", () => {
    expect(saveState({ ...base, savedAt: null }).line).toBe(
      "Saved to your account",
    );
  });

  it("pulses while saving", () => {
    const state = saveState({ ...base, sync: "saving" });
    expect(state.shape).toBe("saving");
    expect(state.line).toBe("Saving to your account");
  });

  it("is saved in this browser while signed out, and offers sign-in", () => {
    const state = saveState({ ...base, account: "signed-out", sync: "off" });
    expect(state.shape).toBe("saved");
    expect(state.line).toBe("Saved in this browser");
    expect(state.detail).toBe(
      "Saved in this browser. Sign in to keep it on every device.",
    );
    expect(state.action).toBe("sign-in");
  });

  it("stays saved in this browser offline, when there's no account to reach", () => {
    expect(
      saveState({ ...base, account: "signed-out", sync: "off", online: false })
        .shape,
    ).toBe("saved");
  });

  it("offers nothing while it doesn't know who's here yet", () => {
    const state = saveState({ ...base, account: "unknown", sync: "off" });
    expect(state.shape).toBe("saved");
    expect(state.action).toBeNull();
  });

  it("is a hollow ring offline, whatever the engine last said", () => {
    for (const sync of ["saved", "saving", "offline"] as const) {
      const state = saveState({ ...base, sync, online: false });
      expect(state.shape).toBe("unsaved");
      expect(state.line).toBe(
        "Offline. Changes stay on this device and save when you're back.",
      );
    }
    expect(saveState({ ...base, sync: "offline" }).shape).toBe("unsaved");
    // Todo's wait in the page: closing it would lose them.
    expect(saveState({ ...base, online: false, heldInPage: true }).line).toBe(
      "Offline. Keep this page open and your changes save when you're back.",
    );
  });

  it("asks to try again when a save failed", () => {
    const state = saveState({ ...base, sync: "error" });
    expect(state.shape).toBe("unsaved");
    expect(state.line).toBe("Couldn't save. Try again.");
    expect(state.action).toBe("retry");
  });

  it("says when the account is full, and what happens to new plans", () => {
    expect(saveState({ ...base, sync: "full" }).detail).toBe(
      "Your account holds 200 schedules. New schedules stay on this device until you delete one.",
    );
    expect(saveState({ ...base, sync: "full-four-year" }).detail).toBe(
      "Your account holds 20 four-year plans. New ones stay on this device until you delete one.",
    );
    expect(saveState({ ...base, sync: "full" }).shape).toBe("unsaved");
  });

  it("says when this browser won't store anything, signed in or not", () => {
    for (const account of ["signed-in", "signed-out"] as const) {
      const state = saveState({ ...base, account, storageFailed: true });
      expect(state.shape).toBe("unsaved");
      expect(state.line).toBe("Not saved. This browser won't store changes.");
    }
  });

  it("checks with the account before calling anything saved", () => {
    expect(saveState({ ...base, sync: "off" }).shape).toBe("saving");
  });
});

// The dot keeps the last state that wasn't "saving", and asks with it: a
// save after coming back online is "Back online, saved", not "Saved".
describe("saveAnnouncement", () => {
  const saved = saveState(base);
  const saving = saveState({ ...base, sync: "saving" });
  const offline = saveState({ ...base, online: false });
  const failed = saveState({ ...base, sync: "error" });

  it("says nothing on the first state, or while saving", () => {
    expect(saveAnnouncement(null, saved)).toBeNull();
    expect(saveAnnouncement(saved, saving)).toBeNull();
  });

  it("says Saved once a save lands", () => {
    expect(saveAnnouncement(saving, saved)).toBe("Saved");
  });

  it("says nothing when nothing a listener cares about changed", () => {
    expect(
      saveAnnouncement(saved, saveState({ ...base, savedAt: NOW - MIN })),
    ).toBeNull();
  });

  it("says offline, then back online", () => {
    expect(saveAnnouncement(saved, offline)).toBe(
      "Offline, changes are kept on this device",
    );
    expect(saveAnnouncement(offline, saving)).toBeNull();
    expect(saveAnnouncement(offline, saved)).toBe("Back online, saved");
  });

  it("says when a save failed", () => {
    expect(saveAnnouncement(saving, failed)).toBe("Couldn't save");
  });
});
