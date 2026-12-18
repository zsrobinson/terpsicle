import { cn } from "cn";
import { CalendarDays, ImageIcon, Share2 } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { weekPictureFileName, weekPictureLayout } from "~/core/share";
import { MiniWeek } from "~/features/generate/mini-week";
import { downloadIcs } from "~/features/register/actions";
import { useAcademicCalendar } from "~/state/data-hooks";
import {
  type CurrentPlan,
  useActiveTerm,
  usePlacedSections,
  useTermCatalog,
} from "~/state/hooks";
import { Button } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { prefersPictureShareSheet } from "./native-share";
import { copyPicture, downloadPicture, sharePicture } from "./picture";
import { paintWeekPicture } from "./week-picture-canvas";

// Schedule's Share, under the link: the week's preview, a picture of it and
// the term's .ics (docs/decisions.md, "Share: link, picture or calendar").
// Its own chunk, loaded as the popover opens: the .ics code and the week's
// thumbnail load with Register and Generate, not with Schedule's first page.

/** The week under the link: its preview, Copy picture and Add to calendar. */
export function WeekShare({ current }: { current: CurrentPlan }) {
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
      ? "Add a course first."
      : notPublished
        ? `${termName}'s dates aren't published yet. Check back once the provost posts the academic calendar.`
        : calendar.state === "error"
          ? "Couldn't load the term's dates. Check your connection and open Share again."
          : null;
  // Said under the buttons, where a finger can read it too, and only while
  // one of them can't be used (its dates still loading is over in a moment).
  const whyNotId = useId();
  const whyNot =
    sections.length === 0
      ? calendarWhyNot
      : [
          hasClasses ? null : "A picture needs a class with set times.",
          calendarWhyNot,
        ]
          .filter(Boolean)
          .join(" ");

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
        className={cn("h-20 border border-hairline bg-bg p-1", RADIUS.inset)}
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
        <Button
          variant="outline"
          className="flex-1 aria-disabled:opacity-50"
          aria-disabled={!hasClasses}
          aria-describedby={!hasClasses ? whyNotId : undefined}
          onClick={onPicture}
        >
          {viaSheet ? (
            <Share2 aria-hidden="true" />
          ) : (
            <ImageIcon aria-hidden="true" />
          )}
          {viaSheet ? "Share picture" : "Copy picture"}
        </Button>
        <Button
          variant="outline"
          className="flex-1 aria-disabled:opacity-50"
          // aria-disabled, not disabled: focus still finds why, below.
          aria-disabled={!calendarReady || calendarWhyNot !== null}
          aria-describedby={calendarWhyNot ? whyNotId : undefined}
          onClick={() => {
            if (!calendarReady || calendarWhyNot !== null) return;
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
      </div>
      {whyNot ? (
        <p id={whyNotId} className="text-muted text-xs">
          {whyNot}
        </p>
      ) : null}
    </div>
  );
}
