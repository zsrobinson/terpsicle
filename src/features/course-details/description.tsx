import { cn } from "cn";
import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "~/ui/button";
import { useGrow } from "~/ui/collapse";

/** A muted label over its text, at full length: whether you can register can turn on the last words. */
export function LabelledText({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-muted text-xs">{label}</dt>
      <dd className="mt-0.5 text-pretty text-sm">{children}</dd>
    </div>
  );
}

/**
 * The catalog's description: four lines, then "Show more" when there's more.
 * Only the clamp changes as it opens, so the lines already shown stay put.
 */
export function Description({
  text,
  open,
  onOpenChange,
}: {
  text: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new words are measured again
  useLayoutEffect(() => {
    const p = ref.current;
    // Whole, it can't say whether the clamp would cut it: what was found holds.
    if (!p || open) return;
    const measure = () => {
      // Part way through a fold it's taller or shorter than its clamp, which
      // says nothing of its words: the button would go, and focus with it.
      // What was found holds, and its height settling measures it again.
      if ((p.getAnimations?.() ?? []).length > 0) return;
      setLong(p.scrollHeight > p.clientHeight + 1);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(p);
    return () => watch.disconnect();
  }, [open, text]);

  const growFrom = useGrow(ref, open);

  return (
    <div data-testid="about-course">
      <p
        ref={ref}
        id={id}
        className={cn("text-pretty text-sm", !open && "line-clamp-4")}
      >
        {text}
      </p>
      {long || open ? (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            growFrom();
            onOpenChange(!open);
          }}
          // Its words on the text's left edge.
          className="-ml-2 mt-1 px-2 text-muted"
        >
          {open ? "Show less" : "Show more"}
        </Button>
      ) : null}
    </div>
  );
}
