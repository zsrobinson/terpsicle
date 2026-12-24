import { useCallback } from "react";
import { create } from "zustand";
import { useAccount } from "~/features/auth/account-store";
import type { ReviewDraft } from "./composer";

// A review you've started and not posted, by the page it's on, and a change
// you've started to one of yours, by its id: there when you come back from
// looking at the instructor or another course, until it's sent. In this tab's memory only, as Chat's unsent words are
// (features/chat/unsent.ts): it's never put in storage, and signing out drops it.

const useUnsentStore = create<Record<string, ReviewDraft>>()(() => ({}));

/** Nothing you'd miss: a term or an instructor may be your plans' answer. */
const isEmpty = (draft: ReviewDraft) =>
  !draft.body?.trim() && !draft.rating && !draft.grade;

/** Forgets every page's. */
export function forgetUnsentReviews(): void {
  useUnsentStore.setState({}, true);
}

// The store lives as long as the tab, whichever page you sign out from.
useAccount.subscribe((next, prev) => {
  if (next.status === "loading") return;
  if (next.user?.id !== prev.user?.id) forgetUnsentReviews();
});

/** What's unsent under `page` (or a review's id), and what changes it (null drops it). */
export function useUnsentReview(
  page: string,
): [ReviewDraft | null, (draft: ReviewDraft | null) => void] {
  return [
    useUnsentStore((s) => s[page] ?? null),
    useCallback(
      (draft) => {
        const { [page]: _, ...others } = useUnsentStore.getState();
        useUnsentStore.setState(
          draft === null || isEmpty(draft)
            ? others
            : { ...others, [page]: draft },
          true,
        );
      },
      [page],
    ),
  ];
}
