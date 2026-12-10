import { cn } from "cn";
import { lazy, Suspense } from "react";
import type { CourseCode, CourseColor } from "~/core/schema";
import { sharePayloadFromPlan, shareUrl } from "~/core/share";
import { track } from "~/lib/analytics";
import { useCurrentPlan } from "~/state/hooks";
import { BAR_ICON_BUTTON } from "~/ui/button";
import { ShareButton } from "./share-button";

// Schedule's Share button in its bar (DATA.md §8): the plan on screen as a
// share link, with its term's blocks and its courses' colors. A shared plan
// open read-only shares the same way, so a link can be passed on. Under the
// link, the week itself: a picture of it to paste into a group chat, and
// the term's .ics, as the Register tab makes it (docs/decisions.md, "Share:
// link, picture or calendar").

const WeekShare = lazy(() =>
  import("./week-share").then((m) => ({ default: m.WeekShare })),
);

export function ScheduleShare() {
  const current = useCurrentPlan();
  // Share's place before the plan is read, so nothing beside it moves when
  // it comes (docs/PRODUCT-MODEL.md §2.2).
  if (!current)
    return (
      <span
        aria-hidden="true"
        data-share-slot=""
        className={cn(BAR_ICON_BUTTON, "pointer-events-none invisible")}
      />
    );
  const { plan, blocks, colors } = current;
  return (
    <ShareButton
      title={`Share ${plan.name}`}
      tooltip="Share this schedule: a link, a picture or a calendar file"
      link={() => {
        const planColors: Record<CourseCode, CourseColor> = {};
        for (const [code, color] of Object.entries(colors))
          if (color) planColors[code] = color;
        return shareUrl(
          window.location.origin,
          sharePayloadFromPlan(plan, blocks, planColors),
        );
      }}
      note="The link holds a copy of this schedule in the URL itself, so it won't change when you edit the schedule later."
      onCopied={() => track("share_link_copied", { product: "schedule" })}
      onShared={() => track("share_link_shared", { product: "schedule" })}
    >
      {/* Its height held while it loads, so the popover doesn't jump. */}
      <Suspense
        fallback={<div className="h-33 border-hairline border-t max-md:h-36" />}
      >
        <WeekShare current={current} />
      </Suspense>
    </ShareButton>
  );
}
