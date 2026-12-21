import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

// A drill-in's header says where Back goes; the course's code and title are
// the first thing under it, and scroll away. Once they're out of sight the
// header says them too, so a course is named 40 sections down. The title
// watches itself (`useDrillTitle`) and the Back bar reads what it found
// (`useScrolledTitle`), in one `DrillTitleScope` per drill-in.

export type DrillTitle = { code: string; title: string };

const Watch = createContext<{
  bar: RefObject<HTMLDivElement | null>;
  report: (title: DrillTitle | null) => void;
} | null>(null);
const Scrolled = createContext<DrillTitle | null>(null);
/** The Back row's end, for what the drill-in puts there itself. */
const RowEnd = createContext<{
  el: HTMLElement | null;
  set: (el: HTMLElement | null) => void;
}>({ el: null, set: () => undefined });

export function DrillTitleScope({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const [scrolled, report] = useState<DrillTitle | null>(null);
  const [el, set] = useState<HTMLElement | null>(null);
  const end = useMemo(() => ({ el, set }), [el]);
  // Stable: scrolling past the title draws the bar again, not the details.
  const watch = useMemo(() => ({ bar, report }), []);
  return (
    <Watch value={watch}>
      <RowEnd value={end}>
        <Scrolled value={scrolled}>{children}</Scrolled>
      </RowEnd>
    </Watch>
  );
}

/** The bar's ref, and the title once it has scrolled up under the bar. */
export function useScrolledTitle() {
  return { bar: useContext(Watch)?.bar, title: useContext(Scrolled) };
}

/** The ref for where the Back bar keeps `DrillControls`. */
export const useDrillControlsRef = () => useContext(RowEnd).set;

/**
 * A drill-in's own controls, drawn at the end of its Back row (`controls` on
 * DrillBackBar). From the drill-in, so the row, which every page of a
 * workbench has, never loads their code.
 */
export function DrillControls({ children }: { children: ReactNode }) {
  const { el } = useContext(RowEnd);
  return el && createPortal(children, el);
}

/** A ref for the block that holds the drill-in's code and title. */
export function useDrillTitle(code: string, title: string) {
  const watch = useContext(Watch);
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el || !watch || typeof IntersectionObserver === "undefined") return;
      const observer = new IntersectionObserver((entries) => {
        const at = entries.at(-1);
        if (!at) return;
        // Out of sight below it (a phone's drawer at its lowest) or not laid
        // out (another tool is open) isn't scrolled past.
        const under = watch.bar.current?.getBoundingClientRect().bottom ?? 0;
        const past =
          !at.isIntersecting &&
          at.boundingClientRect.height > 0 &&
          at.boundingClientRect.bottom <= under + 1;
        watch.report(past ? { code, title } : null);
      });
      observer.observe(el);
      return () => {
        observer.disconnect();
        watch.report(null);
      };
    },
    [watch, code, title],
  );
}
