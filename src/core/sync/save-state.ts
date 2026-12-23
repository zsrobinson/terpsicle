import { SYNC_MAX_FOUR_YEAR_DOCS, SYNC_MAX_PLANS } from "../schema/sync-api";
import { relativeWords } from "../words/relative";

// The save dot (docs/PRODUCT-MODEL.md §6.1): one dot in a workbench's bar says
// where your changes are. Three states, each a shape as well as a color, since
// color is never the only signal: saved (a filled dot), saving (the dot with a
// pulsing ring) and not saved to your account yet (a hollow ring: offline, a
// failed save, a full account, a browser that won't store anything). Its
// tooltip and the account menu's status line say the sentence; its popover says
// what to do, if anything.

/** Plan sync's status (~/features/sync/status), "off" while it isn't running. */
export type SyncStatusWord =
  | "off"
  | "saving"
  | "saved"
  /** No network: changes wait on this device. */
  | "offline"
  /** The server answered with an error; the engine keeps retrying. */
  | "error"
  /** The account holds SYNC_MAX_PLANS plans; new ones can't be saved. */
  | "full"
  /** The account holds SYNC_MAX_FOUR_YEAR_DOCS four-year plans; the same. */
  | "full-four-year";

export type SaveShape = "saved" | "saving" | "unsaved";

/** Why the dot looks as it does: which sentence, and what a listener hears. */
export type SaveReason =
  | "account"
  | "browser"
  | "saving"
  | "offline"
  | "error"
  | "full"
  | "storage";

export type SaveInput = {
  /** Signed in saves to the account; "unknown" while /api/me answers. */
  account: "signed-in" | "signed-out" | "unknown";
  sync: SyncStatusWord;
  online: boolean;
  /** This browser won't store anything (private mode, storage full). */
  storageFailed?: boolean;
  /** When the account last took a save, if this page saw it. */
  savedAt: number | null;
  now: number;
  /**
   * Changes made offline wait in the page, not on the device (Todo's), so
   * closing it would lose them.
   */
  heldInPage?: boolean;
};

export type SaveState = {
  shape: SaveShape;
  reason: SaveReason;
  /** The sentence: the dot's tooltip and the account menu's status line. */
  line: string;
  /** The popover's: the sentence and what to do about it. */
  detail: string;
  /** The popover's one control: sign in, or try the save again. */
  action: "sign-in" | "retry" | null;
};

const OFFLINE =
  "Offline. Changes stay on this device and save when you're back.";
const OFFLINE_IN_PAGE =
  "Offline. Keep this page open and your changes save when you're back.";

function state(
  shape: SaveShape,
  reason: SaveReason,
  line: string,
  detail = line,
  action: SaveState["action"] = null,
): SaveState {
  return { shape, reason, line, detail, action };
}

/** What the dot shows for where your changes are now. */
export function saveState(input: SaveInput): SaveState {
  if (input.storageFailed)
    return state(
      "unsaved",
      "storage",
      "Not saved. This browser won't store changes.",
      "Not saved. This browser won't store changes, so they last until you close the tab.",
    );
  if (input.account !== "signed-in")
    return state(
      "saved",
      "browser",
      "Saved in this browser",
      input.account === "signed-out"
        ? "Saved in this browser. Sign in to keep it on every device."
        : "Saved in this browser.",
      input.account === "signed-out" ? "sign-in" : null,
    );
  if (!input.online || input.sync === "offline")
    return state(
      "unsaved",
      "offline",
      input.heldInPage ? OFFLINE_IN_PAGE : OFFLINE,
    );
  switch (input.sync) {
    case "error":
      return state(
        "unsaved",
        "error",
        "Couldn't save. Try again.",
        "Couldn't save to your account. Your changes are kept on this device.",
        "retry",
      );
    case "full":
      return state(
        "unsaved",
        "full",
        "Your account is full. New schedules stay on this device.",
        `Your account holds ${SYNC_MAX_PLANS} schedules. New schedules stay on this device until you delete one.`,
      );
    case "full-four-year":
      return state(
        "unsaved",
        "full",
        "Your account is full. New four-year plans stay on this device.",
        `Your account holds ${SYNC_MAX_FOUR_YEAR_DOCS} four-year plans. New ones stay on this device until you delete one.`,
      );
    case "saved": {
      const when =
        input.savedAt === null ? "" : relativeWords(input.savedAt, input.now);
      const line = when
        ? `Saved to your account · ${when}`
        : "Saved to your account";
      return state("saved", "account", line, `${line}.`);
    }
    // Saving, or signed in with sync not started yet: nothing is called
    // saved before the account has said so.
    default:
      return state("saving", "saving", "Saving to your account");
  }
}

/** What a polite live region says for a change, if anything. */
const SPOKEN: Record<SaveReason, string | null> = {
  account: "Saved",
  browser: null,
  saving: null,
  offline: "Offline, changes are kept on this device",
  error: "Couldn't save",
  full: "Your account is full",
  storage: "Not saved",
};

/**
 * What a screen reader hears as the dot changes (§6.1: "Saved", "Offline,
 * changes are kept on this device", "Back online, saved"), or null for
 * nothing. `before` is the last state that wasn't saving, null on the
 * first: a page opening says nothing, and neither does a save starting.
 */
export function saveAnnouncement(
  before: SaveState | null,
  next: SaveState,
): string | null {
  if (before === null || next.reason === "saving") return null;
  if (before.reason === next.reason) return null;
  if (before.reason === "offline" && next.reason === "account")
    return "Back online, saved";
  return SPOKEN[next.reason];
}
