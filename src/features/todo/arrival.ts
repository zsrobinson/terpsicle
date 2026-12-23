import { type RefObject, useEffect } from "react";
import { create } from "zustand";
import { flashDone } from "~/ui/confetti";

// Where a task just added or moved went: its card or row comes into view and
// takes one soft flash as it lands, the same on the week, in No date and on
// a phone.

const useArriving = create<{ uid: string | null }>()(() => ({ uid: null }));

export function showArrival(uid: string): void {
  useArriving.setState({ uid });
}

/** For a task's own element: shows it, once, when it's the one arriving. */
export function useArrival(
  uid: string,
  row: RefObject<HTMLElement | null>,
): void {
  const arriving = useArriving((s) => s.uid === uid);
  useEffect(() => {
    const el = row.current;
    if (!arriving || !el) return;
    useArriving.setState({ uid: null });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({
      block: "nearest",
      behavior: still ? "auto" : "smooth",
    });
    flashDone(el);
  }, [arriving, row]);
}
