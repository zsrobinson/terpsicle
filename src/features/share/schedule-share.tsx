import { track } from "~/lib/analytics";
import { lazyComponent } from "~/lib/lazy-component";
import { useCurrentPlan } from "~/state/hooks";
import { useShare } from "~/state/share-store";
import { scheduleLink } from "./schedule-link";
import { ShareButton } from "./share-button";
import { SharePlaceholder } from "./share-placeholder";

// Schedule's Share button in its bar (DATA.md §8): the plan on screen as a
// share link, with its term's blocks and its courses' colors. A shared plan
// open read-only shares the same way, so a link can be passed on. Under the
// link, the week itself: a picture of it to paste into a group chat, and
// the term's .ics, as the Register tab makes it (docs/decisions.md, "Share:
// link, picture or calendar").

const WeekShare = lazyComponent(
  () => import("./week-share").then((m) => m.WeekShare),
  // The link over it still works.
  () => (
    <p role="status" className="border-hairline border-t pt-3 text-muted">
      The picture and calendar file didn't load. Check your connection and open
      Share again.
    </p>
  ),
  {
    // Its height held while it loads, so the popover doesn't jump.
    Loading: () => (
      <div className="h-33 border-hairline border-t max-md:h-36" />
    ),
  },
);

export function ScheduleShare() {
  const current = useCurrentPlan();
  // A shared schedule's bar has its pill, not the schedules menu with
  // "Share …" in it: a phone keeps the icon there.
  const shared = useShare((s) => s.shared !== null);
  // Share before the plan is read, drawn as it will be, so the bar is its
  // final shape from the first frame (docs/PRODUCT-MODEL.md §2.2).
  if (!current) return <SharePlaceholder />;
  return (
    <ShareButton
      title={`Share ${current.plan.name}`}
      tooltip="Share this schedule: a link, a picture or a calendar file"
      link={() => scheduleLink(current)}
      note="The link holds a copy of this schedule in the URL itself, so it won't change when you edit the schedule later."
      onCopied={() => track("share_link_copied", { product: "schedule" })}
      onShared={() => track("share_link_shared", { product: "schedule" })}
      phone={shared}
    >
      <WeekShare current={current} />
    </ShareButton>
  );
}
