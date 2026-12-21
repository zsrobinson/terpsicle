import {
  Fragment,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** One way to say a line: its words, and how they're drawn where that's more. */
export type LineForm = { words: string; show?: ReactNode };

/**
 * The first of `forms` that fits its line whole, as laid out, the longest
 * first. It fills its container and weighs each form in its own width before
 * the browser paints, again whenever that width or the words change, so a
 * phone turned or a window resized gets the longer form back. Where not even
 * the last fits, it's cut with an ellipsis, like any other line. A tooltip
 * given `wordless` opens while a shorter form shows.
 */
export function FittingLine({ forms }: { forms: readonly LineForm[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pick, setPick] = useState(0);
  const [room, setRoom] = useState(0);
  const said = forms.map((form) => form.words).join("\n");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setRoom(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // A new width or new words: weigh them again from the longest.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `room` and `said` are the triggers
  useLayoutEffect(() => setPick(0), [room, said]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || pick >= forms.length - 1) return;
    if (el.scrollWidth > el.clientWidth) setPick(pick + 1);
  });
  const form = forms[Math.min(pick, forms.length - 1)];
  return (
    <span
      ref={ref}
      className="block w-full min-w-0 truncate"
      data-fitting-form={pick}
    >
      {/* Keyed, so a form's parts never carry into the next one's. */}
      <Fragment key={pick}>{form?.show ?? form?.words}</Fragment>
    </span>
  );
}
