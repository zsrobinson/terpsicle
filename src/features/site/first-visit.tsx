import { useRouterState } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { cn } from "cn";
import { type ReactNode, useState } from "react";
import { chatPath, parseChatPath } from "~/core/chat/room-paths";
import { newYorkClock } from "~/core/todo/list";
import { SignInMoment } from "~/features/chat/sign-in-moment";
import { PlanFirstVisit } from "~/features/four-year/first-visit";
import { TodoFrontDoor } from "~/features/todo/front-door";
import { frontDoorAt } from "~/lib/first-frame";
import { sessionMark } from "~/lib/session-mark";

// A first visit's page, drawn by the Worker before the page's own code (a slow
// phone read nothing for 4 seconds, then one page of fixed words): Todo and
// Chat signed out, and the start of a four-year plan. The Worker doesn't know
// who's asking, only whether the request had a session, so CSS shows it where
// this browser was last signed out, or has no plan (~/lib/boot-hints). Its
// links work as they are; Plan's controls need the page's code, so they're
// disabled until it's in.
//
// Start's compiler drops the server branch, and the pages with it, from the
// browser's build. There the loading state shows the Worker's HTML again, as it
// finds it in the document, until the page takes its place. It has to: the
// router may mount the loading state afresh while a route's loader runs, and
// without it the page would blink.

const draw = createIsomorphicFn()
  .server((href: string): ReactNode => {
    if (sessionMark() === "in") return null;
    const { pathname, searchParams } = new URL(href, "https://terpsicle.com");
    const product = frontDoorAt(pathname);
    if (product === "todo") return <TodoFrontDoor />;
    if (product === "plan")
      return (
        <fieldset disabled className="contents">
          <PlanFirstVisit today={newYorkClock(Date.now()).date} go={() => {}} />
        </fieldset>
      );
    const at = parseChatPath(pathname, searchParams) ?? {};
    return <SignInMoment returnTo={chatPath(at)} course={at.course} />;
  })
  .client((_href: string): ReactNode => undefined);

/** The Worker's HTML for a product, while it's still in the document. */
function drawnFor(product: string | null): string | undefined {
  if (typeof document === "undefined") return undefined;
  return document.querySelector(`[data-first-visit="${product}"]`)?.innerHTML;
}

/** Where the page shows, and its loading state doesn't. */
const SHOWN = {
  account: {
    page: "[:root[data-boot-account=out]_&]:flex",
    loading: "[:root[data-boot-account=out]_&]:hidden",
  },
  plan: {
    page: "[:root[data-boot-account=out]:not([data-boot-four-year])_&]:flex",
    loading:
      "[:root[data-boot-account=out]:not([data-boot-four-year])_&]:hidden",
  },
} as const;

/**
 * The first visit as the Worker drew it, and `children` (the page's loading
 * state) everywhere else: signed in, or on the way here from another page,
 * where the browser has nothing drawn to keep.
 */
export function FirstVisit({ children }: { children: ReactNode }) {
  const href = useRouterState({ select: (s) => s.location.href });
  const product = useRouterState({
    select: (s) => frontDoorAt(s.location.pathname),
  });
  // `/plan?demo=1` opens the sample plan, not a first visit.
  const demo = useRouterState({ select: (s) => "demo" in s.location.search });
  const [drawn] = useState(() => drawnFor(product));
  if (!product || demo) return children;
  const page = draw(href);
  if (page === undefined && drawn === undefined) return children;
  const shown = SHOWN[product === "plan" ? "plan" : "account"];
  const box = cn("hidden flex-1 flex-col", shown.page);
  return (
    <>
      {page === undefined ? (
        <div
          data-first-visit={product}
          className={box}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: the Worker's own HTML, as it sent it
          dangerouslySetInnerHTML={{ __html: drawn ?? "" }}
        />
      ) : (
        <div data-first-visit={product} className={box}>
          {page}
        </div>
      )}
      <div className={cn("contents", shown.loading)}>{children}</div>
    </>
  );
}
