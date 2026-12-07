import { CalendarDays, ImageIcon, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { CourseCode, CourseColor } from "~/core/schema";
import {
  sharePayloadFromPlan,
  shareUrl,
  weekPictureFileName,
  weekPictureLayout,
} from "~/core/share";
import { MiniWeek } from "~/features/generate/mini-week";
import { downloadIcs } from "~/features/register/actions";
import { track } from "~/lib/analytics";
import { useAcademicCalendar } from "~/state/data-hooks";
import {
  type CurrentPlan,
  useActiveTerm,
  useCurrentPlan,
  usePlacedSections,
  useTermCatalog,
} from "~/state/hooks";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { prefersPictureShareSheet } from "./native-share";
import { copyPicture, downloadPicture, sharePicture } from "./picture";
import { ShareButton } from "./share-button";
import { paintWeekPicture } from "./week-picture-canvas";

// Schedule's Share button in its bar (DATA.md §8): the plan on screen as a
// share link, with its term's blocks and its courses' colors. A shared plan
// open read-only shares the same way, so a link can be passed on. Under the
// link, the week itself: a picture of it to paste into a group chat, and
// the term's .ics, as the Register tab makes it (docs/decisions.md, "Share:
// link, picture or calendar").

export function ScheduleShare() {
  const current = useCurrentPlan();
  if (!current) return null;
  const { plan, blocks, colors } = current;
  return (
    <ShareButton
      title={`Share ${plan.name}`}
      tooltip="Share this plan: a link, a picture or a calendar file"
      link={() => {
        const planColors: Record<CourseCode, CourseColor> = {};
        for (const [code, color] of Object.entries(colors))
          if (color) planColors[code] = color;
        return shareUrl(
          window.location.origin,
          sharePayloadFromPlan(plan, blocks, planColors),
        );
      }}
      note="The link holds a copy of this plan in the URL itself, so it won't change when you edit the plan later."
      onCopied={() => track("share_link_copied", { product: "schedule" })}
      onShared={() => track("share_link_shared", { product: "schedule" })}
    >
      <WeekShare current={current} />
    </ShareButton>
  );
}

/** The week under the link: its preview, Copy picture and Add to calendar. */
function WeekShare({ current }: { current: CurrentPlan }) {
  const { plan, termId, colors } = current;
  const { term } = useActiveTerm();
  const termName = term?.name ?? "This term";
  const sections = usePlacedSections();
  const index = useTermCatalog(termId)?.index;
  // Mounted only while the popover is open: the term's dates load then, from
  // the same cache the Register tab reads.
  const calendar = useAcademicCalendar(termId);

  const layout = useMemo(
    () =>
      weekPictureLayout({
        title: plan.name,
        subtitle: termName,
        sections,
        colors,
      }),
    [plan.name, termName, sections, colors],
  );
  const hasClasses = layout.classes.length > 0;
  const fileName = weekPictureFileName(plan.name);

  // Drawn as the popover opens, so a phone's share sheet can take the file
  // within the press (it can't wait for a canvas), and Copy has it at once.
  const [png, setPng] = useState<Promise<Blob> | null>(null);
  const [ready, setReady] = useState<Blob | null>(null);
  useEffect(() => {
    setReady(null);
    if (!hasClasses) {
      setPng(null);
      return;
    }
    let live = true;
    const drawing = paintWeekPicture(layout);
    // A failed drawing is reported when a button uses it.
    drawing.catch(() => undefined);
    setPng(drawing);
    void drawing.then(
      (blob) => {
        if (live) setReady(blob);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [layout, hasClasses]);

  const [viaSheet] = useState(prefersPictureShareSheet);

  const calendarReady = calendar.state === "ready";
  const notPublished =
    calendarReady &&
    (calendar.calendar === null || calendar.calendar.status !== "published");
  const calendarWhyNot =
    sections.length === 0
      ? "Add a course first"
      : notPublished
        ? `${termName}'s dates aren't published yet. Check back once the provost posts the academic calendar.`
        : calendar.state === "error"
          ? "Couldn't load the term's dates. Check your connection and open Share again."
          : !calendarReady
            ? "Loading the term's dates…"
            : null;

  const onPicture = () => {
    if (!hasClasses) return;
    const drawing = png ?? paintWeekPicture(layout);
    if (viaSheet) {
      if (ready) void sharePicture(ready, fileName, plan.name);
      // Not drawn yet: the sheet can't wait, so save the file instead.
      else void downloadPicture(drawing, fileName);
      return;
    }
    void copyPicture(drawing, fileName);
  };

  return (
    <div className="space-y-2 border-hairline border-t pt-3">
      <div
        role="img"
        aria-label={`${plan.name}'s week`}
        className="h-20 rounded-md border border-hairline bg-bg p-1"
      >
        {index ? (
          <MiniWeek
            sections={sections.map((s) => s.key)}
            index={index}
            colors={colors}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <WithTooltip
          label={
            !hasClasses
              ? "Add a class with set times first"
              : viaSheet
                ? "Send a picture of this week from your share sheet"
                : "Copy a picture of this week, to paste anywhere"
          }
        >
          <Button
            variant="outline"
            className="flex-1 aria-disabled:cursor-default aria-disabled:opacity-50"
            aria-disabled={!hasClasses}
            onClick={onPicture}
          >
            {viaSheet ? (
              <Share2 aria-hidden="true" />
            ) : (
              <ImageIcon aria-hidden="true" />
            )}
            {viaSheet ? "Share picture" : "Copy picture"}
          </Button>
        </WithTooltip>
        <WithTooltip
          label={
            calendarWhyNot ??
            "Download a file for Google Calendar, Apple Calendar or Outlook"
          }
        >
          <Button
            variant="outline"
            className="flex-1 aria-disabled:cursor-default aria-disabled:opacity-50"
            // aria-disabled, not disabled: the tooltip still says why.
            aria-disabled={calendarWhyNot !== null}
            onClick={() => {
              if (calendarWhyNot !== null) return;
              downloadIcs({
                termId,
                termName,
                sections,
                calendar: calendar.calendar,
              });
            }}
          >
            <CalendarDays aria-hidden="true" />
            Add to calendar
          </Button>
        </WithTooltip>
      </div>
    </div>
  );
}
