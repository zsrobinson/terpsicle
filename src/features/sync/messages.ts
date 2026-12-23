import { SYNC_MAX_FOUR_YEAR_DOCS, SYNC_MAX_PLANS } from "~/core/schema";
import type { SyncNotice } from "./engine";

// Plan sync's words (SPEC §3.13: plain, specific, contractions). Every notice
// is a quiet toast: sync never asks anything and never blocks (DESIGN §5).

export interface SyncToast {
  title: string;
  description?: string;
}

/**
 * "Your 3 schedules and your four-year plan", "Your 2 four-year plans": plans
 * and four-year plans counted together (V3 §2.4), and whether that's one
 * thing or more. `owner` starts the words and `again` names the owner after
 * "and"; `other` says "other" before plans, for the account's own.
 */
function counted(
  planCount: number,
  fourYearCount: number,
  words: { owner: string; again: string; other?: boolean },
): { words: string; many: boolean } {
  const parts: string[] = [];
  const more = words.other ? "other " : "";
  if (planCount === 1) parts.push(`${words.owner} ${more}schedule`);
  else if (planCount > 1)
    parts.push(`${words.owner} ${planCount} ${more}schedules`);
  const owner = parts.length > 0 ? words.again : words.owner;
  if (fourYearCount === 1) parts.push(`${owner} four-year plan`);
  else if (fourYearCount > 1)
    parts.push(`${owner} ${fourYearCount} four-year plans`);
  return { words: parts.join(" and "), many: planCount + fourYearCount > 1 };
}

function kept(list: readonly { from: string; to: string }[]): string {
  const [first, ...rest] = list;
  if (!first) return "";
  const more =
    rest.length === 0 ? "" : ` (and ${rest.length} more the same way)`;
  return `${first.from} was kept as ${first.to}${more}.`;
}

const ALREADY_HAD = "Your account already had one by that name.";
const BOTH_VERSIONS =
  "Your account had a different version, and you have both now.";

const YOURS = { owner: "Your", again: "your" };
const THE_ACCOUNTS = { owner: "Your account's", again: "its", other: true };

/**
 * This device's work went up to the account under its own names, and that's
 * all: nothing to act on. A new name, a kept copy or a four-year plan swapped
 * for the account's is news, and says so whatever else is on screen.
 */
export function onlySaved(notice: SyncNotice): boolean {
  return (
    notice.kind === "first-sign-in" &&
    notice.renamed.length === 0 &&
    notice.copies.length === 0 &&
    (notice.fourYear.open === null || notice.fourYear.uploaded === 0)
  );
}

/** The toast for a notice, or null when there's nothing worth saying. */
export function syncToast(notice: SyncNotice): SyncToast | null {
  switch (notice.kind) {
    case "first-sign-in": {
      const renamed = notice.renamed.length > 0 ? kept(notice.renamed) : "";
      const copies = notice.copies.length > 0 ? kept(notice.copies) : "";
      if (notice.reset) {
        const details = [
          renamed && `${renamed} ${ALREADY_HAD}`,
          copies && `${copies} ${BOTH_VERSIONS}`,
        ]
          .filter(Boolean)
          .join(" ");
        return details
          ? {
              title: "Your schedules and plans are up to date",
              description: details,
            }
          : null;
      }
      // Plan opens the account's four-year plan. Say so when this device had
      // one of its own, which is no longer the one open.
      const open = notice.fourYear.open;
      const switched = open !== null && notice.fourYear.uploaded > 0;
      const opened = switched ? `${open.name} from your account is open.` : "";
      const accountOnly = counted(
        notice.fromAccount,
        notice.fourYear.fromAccount - (switched ? 1 : 0),
        THE_ACCOUNTS,
      );
      const also = accountOnly.words
        ? `${accountOnly.words} ${accountOnly.many ? "are" : "is"} on this device too.`
        : "";

      // Something of this device's was saved under a new name: that's the news,
      // and the title says it the one way.
      const [first, ...rest] = [...notice.renamed, ...notice.copies];
      if (first) {
        const more =
          rest.length === 0 ? "" : ` (and ${rest.length} more the same way)`;
        const why = notice.renamed.length > 0 ? ALREADY_HAD : BOTH_VERSIONS;
        return {
          title: `${first.from} from this device is saved as ${first.to}${more}`,
          description: [why, opened, also].filter(Boolean).join(" "),
        };
      }

      const uploaded = counted(
        notice.uploaded,
        notice.fourYear.uploaded,
        YOURS,
      );
      const description = [opened, also].filter(Boolean).join(" ") || undefined;
      if (uploaded.words)
        return {
          title: `${uploaded.words} ${uploaded.many ? "are" : "is"} saved to your account`,
          ...(description ? { description } : {}),
        };
      // Only the account's schedules arriving on a device with none of its own:
      // nothing changed that needs saying, and what came is on the page
      // (docs/decisions.md, "Signing in says nothing when nothing changed").
      return null;
    }
    case "conflict-copy":
      return {
        title: `Your changes are kept as ${notice.to}`,
        description: `${notice.from} changed on another device too, so you have both versions.`,
      };
    case "too-many-plans":
      return notice.doc === "four-year"
        ? {
            title: `You have ${SYNC_MAX_FOUR_YEAR_DOCS} four-year plans`,
            description:
              "Delete one to make another. Until then, new ones stay on this device.",
          }
        : {
            title: "Your account is full",
            description: `It holds ${SYNC_MAX_PLANS} schedules. New schedules stay on this device until you delete one.`,
          };
  }
}
