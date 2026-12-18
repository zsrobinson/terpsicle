import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

/**
 * The first of `forms` that fits its line whole, as laid out: each is
 * tried in order before the browser paints, and the room it's weighed in
 * is the line's own, so a phone turned or a window resized weighs them
 * again. Never wrapped, never cut while a shorter form fits.
 */
export function FittingLine({ forms }: { forms: readonly ReactNode[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pick, setPick] = useState(0);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setRoom(el.parentElement?.parentElement?.clientWidth ?? 0),
    );
    if (el.parentElement?.parentElement)
      observer.observe(el.parentElement.parentElement);
    return () => observer.disconnect();
  }, []);
  // A new room: weigh them again from the longest.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `room` is the trigger
  useLayoutEffect(() => setPick(0), [room]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || pick >= forms.length - 1) return;
    if (el.scrollWidth > el.clientWidth + 0.5) setPick(pick + 1);
  });
  return (
    <span
      ref={ref}
      className="block min-w-0 overflow-hidden whitespace-nowrap"
      data-fitting-form={pick}
    >
      {forms[pick]}
    </span>
  );
}
