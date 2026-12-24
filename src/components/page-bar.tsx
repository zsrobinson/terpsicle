import { cn } from "cn";
import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
} from "react";
import { createPortal } from "react-dom";
import { useIsMobile } from "~/hooks/use-media-query";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { UnseenTitle } from "~/ui/page-header";

// A page's own part of the top bar. The bar itself (./app-bar) is mounted
// once, above every page, by the layout route (src/routes/_app.tsx), so the
// products, their names and hover, the account and the keyboard's focus stay
// where they are as pages change. What belongs to the page is drawn by the
// page: `PageBar`, anywhere in it, puts its context and its actions into the
// bar's slots (portals). They keep the page's own React contexts, and they
// arrive and leave in the same commit as the page, so the bar never shows
// another page's actions.
//
// Portals don't render on the server, and needn't: the pages with a part of
// their own render only in the browser (`ssr: false`), and the bar holds
// their slots' places until they mount (~/features/site/app-frame).

/** What the bar needs to know of the page's part to draw around it. */
export interface PageBarState {
  /** It fills the context slot. */
  readonly context: boolean;
  /** The scheduler's phone layout, which measures instead of using CSS. */
  readonly compact: boolean;
  /** It's still loading: the bar keeps the places it held for it. */
  readonly loading: boolean;
}

/** The bar's slots, for the page under it. */
export interface BarSlots {
  readonly context: HTMLElement | null;
  readonly end: HTMLElement | null;
  /** Says what the page puts in the bar, or null as it goes. */
  readonly onPage: (page: PageBarState | null) => void;
}

export const BarSlotsContext = createContext<BarSlots | null>(null);

export function PageBar({
  context,
  save,
  status,
  share,
  compact = false,
  loading = false,
  heading,
}: {
  /** After the divider: the term and plan, the week, the room's term. */
  context?: ReactNode;
  /**
   * A workbench's save dot (~/features/sync/save-dot), given where it sits:
   * after the status, just before Share, from `md`; on a phone (`phone`),
   * beside the account.
   */
  save?: (phone: boolean) => ReactNode;
  /**
   * Before Share: the page's status (the problem count; Todo's ELMS sync),
   * in a slot of its final size.
   */
  status?: ReactNode;
  /** A workbench's Share, an icon before the account cluster (`ShareButton`). */
  share?: ReactNode;
  /** The scheduler's and Plan's phone layout, which measures instead of using CSS. */
  compact?: boolean;
  /** Still loading, with nothing to put in yet: its places stay held. */
  loading?: boolean;
  /**
   * The page's one h1, where the bar holds it: the product's name, unseen
   * because the tab bar or the named tab already shows where you are. The
   * wordmark and the product menu stay plain, or a page would have two h1s
   * ("Terpsicle" and "Schedule") at once (docs/QUALITY-GATE.md).
   */
  heading?: string;
}) {
  const slots = useContext(BarSlotsContext);
  const mobile = useIsMobile();
  const crowded = compact || mobile;
  const onPage = slots?.onPage;
  const hasContext = Boolean(context);
  // Before paint, with the page's own commit: the bar never shows the page
  // before's shape, nor the loading one's, beside this page.
  useLayoutEffect(() => {
    onPage?.({ context: hasContext, compact, loading });
    return () => onPage?.(null);
  }, [onPage, hasContext, compact, loading]);
  if (!slots?.context || !slots.end) return null;
  return (
    <>
      {createPortal(
        <>
          {heading ? <UnseenTitle>{heading}</UnseenTitle> : null}
          {context ? <BarContext>{context}</BarContext> : null}
        </>,
        slots.context,
      )}
      {createPortal(
        <BarActions
          status={status}
          save={save && !crowded ? save(false) : null}
          share={share}
          phoneSave={save && crowded ? save(true) : null}
        />,
        slots.end,
      )}
    </>
  );
}

/** The context's row, one group for the gliding hover. */
export function BarContext({ children }: { children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-h-7 min-w-0 flex-1 items-center gap-2 md:gap-3",
        GLIDE_GROUP,
        // Leading a phone's bar (one with the tab bar), it lines up with the
        // page's text below.
        "[[data-tabbed]_&]:max-md:pl-1",
      )}
    >
      <GlideFill deep />
      {children}
    </div>
  );
}

/** The page's part of the bar's end, before the account cluster. */
export function BarActions({
  status,
  save,
  share,
  phoneSave,
}: {
  status?: ReactNode;
  save?: ReactNode;
  share?: ReactNode;
  phoneSave?: ReactNode;
}) {
  return (
    <>
      {status}
      {save || share ? (
        <div
          data-share-group=""
          className="flex shrink-0 items-center gap-1 max-md:contents"
        >
          {save}
          {share}
        </div>
      ) : null}
      {phoneSave}
    </>
  );
}
