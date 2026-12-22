import { Check } from "lucide-react";
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Mark } from "~/components/brand/mark";
import { LazyTooltip } from "~/components/lazy-tooltip";
import { useMediaQuery } from "~/hooks/use-media-query";
import { lazyComponent } from "~/lib/lazy-component";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { AppLink } from "../app-link";
import { REVIEWS_OUTSIDE, STEPS } from "../copy";
import { HeroWords } from "../hero";
import { Misprint } from "../misprint";
import {
  NAME,
  PAINT,
  PRODUCT_ORDER,
  useReviewsOutside,
  useView,
} from "../products";
import { type DemoState, START } from "./plan-a";
import { Screen } from "./screen";
import { STEP_PRODUCT, type Stage, stageLine, toStage } from "./stages";

// The page's story (docs/DESIGN.md §8): the hero's words, then one step per
// product, beside one product screen that stays in view (sticky, never
// pinned: the page scrolls at the browser's own speed). The screen starts as
// the plain week, and each step puts its product's piece on it as the step
// reaches the middle of the window. The same stages are a click away in the
// steps above the screen, and a Tab away: focus inside a step stages it.
// Reduced motion gets each stage's final frame with no transition
// (marketing.css).

// If their code doesn't arrive, the screen stays the plain week, and asks
// again once the browser is back online (~/lib/lazy-component). They show
// nothing while it comes rather than suspend: a render that suspended on a
// chunk that then failed could stay uncommitted, holding back the rest of
// the page's first update (e2e/build).
const Pieces = lazyComponent<ComponentProps<typeof import("./pieces").Pieces>>(
  () => import("./pieces").then((m) => m.Pieces),
  () => null,
  { Loading: null },
);

/** While the page scrolls to a step it was sent to, scrolling doesn't restage. */
const SENT_MS = 1000;

export function Story() {
  const [stage, setStage] = useState<Stage>(0);
  const [state, setState] = useState<DemoState>(START);
  const [wantPieces, setWantPieces] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const sentUntil = useRef(0);
  const wide = useMediaQuery("(min-width: 1024px)");
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");

  // The stage is the last step whose words have reached the middle of the
  // window (on a phone, the middle of what the screen leaves uncovered).
  // The words, not the step: a desktop's step is taller than its words, so
  // its edge reached the middle well before its heading did and the screen
  // ran ahead of what you were reading. Measured on each frame that
  // scrolls, so a fling, Page Down or a link to #plan lands on the right
  // stage too: crossing events can miss a step that jumps straight past.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const demo = wide ? null : el.querySelector<HTMLElement>(".mk-screen");
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (performance.now() < sentUntil.current) return;
      // Nothing laid out yet (or a test's DOM): nothing to measure.
      if (el.getBoundingClientRect().height === 0) return;
      const line = stageLine(window.innerHeight, demo?.offsetHeight ?? 0);
      let next: Stage = 0;
      for (const step of el.querySelectorAll<HTMLElement>("[data-step]")) {
        const words = step.querySelector("[data-step-words]") ?? step;
        const n = toStage(step.dataset.step);
        if (n !== null && words.getBoundingClientRect().top <= line) next = n;
      }
      setStage(next);
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [wide]);

  // The pieces' code loads once the steps are near, never before the page
  // is up.
  useEffect(() => {
    const steps = root.current?.querySelector("[data-steps]");
    if (!steps || wantPieces) return;
    if (typeof IntersectionObserver === "undefined") {
      setWantPieces(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setWantPieces(true);
      },
      { rootMargin: "0px 0px 50% 0px" },
    );
    observer.observe(steps);
    return () => observer.disconnect();
  }, [wantPieces]);

  const hold = useCallback(() => {
    sentUntil.current = performance.now() + SENT_MS;
  }, []);

  /** A step button: stage it now, and bring its words into view. */
  const go = useCallback(
    (next: Stage) => {
      setWantPieces(true);
      hold();
      setStage(next);
      root.current?.querySelector(`[data-step="${next}"]`)?.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: wide ? "center" : "start",
      });
    },
    [reduced, wide, hold],
  );

  const changed =
    state.ENGL393 !== START.ENGL393 ||
    state.STAT400 !== START.STAT400 ||
    state.watching !== START.watching;

  return (
    <div
      ref={root}
      data-stage={stage}
      className="mk-story mk-grain"
      data-product={stage === 0 ? undefined : STEP_PRODUCT[stage]}
    >
      <div className="mk-wrap mk-story-grid">
        <section
          aria-labelledby="hero-title"
          data-step="0"
          className="mk-hero"
          onFocus={() => {
            hold();
            setStage(0);
          }}
        >
          <HeroWords />
        </section>
        {/* A plain box: on a phone it dissolves (display: contents) so the
            screen sticks through the whole story. */}
        <div className="mk-screen-col">
          <Screen
            stage={stage}
            state={state}
            changed={changed}
            onGo={go}
            onReset={() => setState(START)}
            onIntent={() => setWantPieces(true)}
            pieces={
              wantPieces ? (
                <Pieces stage={stage} state={state} onChange={setState} />
              ) : null
            }
          />
        </div>
        <div data-steps="" className="mk-steps">
          {PRODUCT_ORDER.map((product, i) => (
            <Step
              key={product}
              product={product}
              n={(i + 1) as Exclude<Stage, 0>}
              current={stage === i + 1}
              past={stage > i + 1}
              onFocus={(n) => {
                setWantPieces(true);
                hold();
                setStage(n);
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function Step({
  product,
  n,
  current,
  past,
  onFocus,
}: {
  product: (typeof PRODUCT_ORDER)[number];
  n: Exclude<Stage, 0>;
  /** The page is on it: its words take its color as the page does. */
  current: boolean;
  /** The demo has moved on past it: its words leave the view below it. */
  past: boolean;
  onFocus: (n: Exclude<Stage, 0>) => void;
}) {
  const outside = useReviewsOutside();
  const step =
    product === "reviews" && outside ? REVIEWS_OUTSIDE : STEPS[product];
  const view = useView(product);
  const paint = PAINT[product];
  const link = `mk-link mk-ink inline-flex items-center gap-0.5 font-semibold text-base ${paint.text}`;
  return (
    <section
      id={product}
      aria-labelledby={`${product}-title`}
      data-step={n}
      data-current={current || undefined}
      data-past={past || undefined}
      className="mk-step"
      onFocus={() => onFocus(n)}
    >
      <div data-step-words="" className="mk-step-words">
        {/* The product's name is the heading; the sentence under it says
          what it does. */}
        <h2
          id={`${product}-title`}
          className={`mk-display mk-h2 mk-ink flex items-center gap-3 ${paint.text}`}
        >
          <Mark id={product} size={30} className="mk-ink-mark" />
          <Misprint className={paint.text}>{NAME[product]}</Misprint>
        </h2>
        <p className="mk-lead">{step.one}</p>
        <ul className="mk-facts-list flex flex-col gap-3">
          {step.facts.map((fact) => (
            <li key={fact} className="flex items-start gap-2">
              <Check
                aria-hidden="true"
                className={`mk-check mk-ink shrink-0 ${paint.text}`}
              />
              <span>{fact}</span>
            </li>
          ))}
        </ul>
        <p className="mk-try text-muted text-sm">
          {step.tryItTouch ? (
            // Both are in the page from the first paint, which can't know
            // the pointer: the one for this pointer shows.
            <>
              <span className="pointer-coarse:hidden">{step.tryIt}</span>
              <span className="hidden pointer-coarse:inline">
                {step.tryItTouch}
              </span>
            </>
          ) : (
            step.tryIt
          )}
        </p>
        <div>
          <LazyTooltip label={view.tooltip}>
            {view.outside ? (
              <a href={view.to} {...OUTSIDE_TAB} className={link}>
                {view.label}
                <OutsideArrow />
              </a>
            ) : (
              <AppLink to={view.to} early={current} className={link}>
                {view.label}
              </AppLink>
            )}
          </LazyTooltip>
        </div>
      </div>
    </section>
  );
}
