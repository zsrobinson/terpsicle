import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRightLeft, Bell, Minus, Plus } from "lucide-react";
import type { ReactElement } from "react";
import {
  type CourseCode,
  type Section,
  type SectionCode,
  sectionKey,
  type TermId,
} from "~/core/schema";
import {
  rememberPendingWatch,
  stopWatchingMutation,
  useSeatWatch,
  watchSeatMutation,
} from "~/features/alerts/seat-watches";
import { SignInMenuItem } from "~/features/auth/sign-in-menu-item";
import { currentPath } from "~/features/auth/sign-in-panel";
import { COURSE_ACTIONS } from "~/features/courses/action-names";
import { removeCourse } from "~/features/courses/actions";
import { copySectionNumber } from "~/features/courses/copy-section";
import { switchSection } from "~/features/schedule/actions";
import { useSeatWatchList } from "~/state/query/seat-watches";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuSub,
  ActionMenuText,
} from "~/ui/action-menu";
import { WatchHow } from "./watch-explainer";
import { SIGN_IN_TO_WATCH, WatchHeadline, watchLine } from "./watch-words";
import { meetingWords } from "./words";

// On a touch screen, what a tap on a section's row opens: the kit's menu (a
// sheet of rows on a phone), with the actions a mouse finds on the row's
// hover, so the row itself keeps one button (docs/RULES.md §8). Its own
// chunk, so a menu's code loads with the first tap, not with course details
// (scripts/check-bundle.ts).

const ICON = "text-muted";

export interface SectionSheetProps {
  /** The row's button. */
  trigger: ReactElement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseCode: CourseCode;
  section: Section;
  termId: TermId;
  /** The plan's own section of this course, if it has one. */
  placedCode: SectionCode | null;
  planName: string;
  /** A shared schedule: nothing adds, switches or takes out. */
  readOnly: boolean;
  /** Whether its seats can be watched. */
  bell: boolean;
  full: boolean;
}

export function SectionSheet({
  trigger,
  open,
  onOpenChange,
  courseCode,
  section,
  termId,
  placedCode,
  planName,
  readOnly,
  bell,
  full,
}: SectionSheetProps) {
  const { code, meetings } = section;
  const placed = code === placedCode;
  return (
    <ActionMenu
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      tooltip={null}
      title={`${courseCode} · ${code}`}
      description={
        meetings.length === 0
          ? "Contact the department for times"
          : meetings.map((m, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a section's meetings keep their order
              <span key={i} className="block">
                {meetingWords(m)}
              </span>
            ))
      }
    >
      {readOnly ? null : (
        <>
          {placed ? (
            <ActionMenuItem
              icon={<Minus aria-hidden="true" className={ICON} />}
              onSelect={() => removeCourse(courseCode, "details")}
            >
              Remove from {planName}
            </ActionMenuItem>
          ) : (
            <ActionMenuItem
              icon={
                placedCode ? (
                  <ArrowRightLeft aria-hidden="true" className={ICON} />
                ) : (
                  <Plus aria-hidden="true" className={ICON} />
                )
              }
              onSelect={() => switchSection(courseCode, code, "list")}
            >
              {placedCode ? `Switch to ${code}` : `Add to ${planName}`}
            </ActionMenuItem>
          )}
          <ActionMenuSeparator />
        </>
      )}
      <ActionMenuItem
        icon={<COURSE_ACTIONS.copy.icon aria-hidden="true" className={ICON} />}
        tooltip={COURSE_ACTIONS.copy.tooltip()}
        onSelect={() => void copySectionNumber(courseCode, code)}
      >
        {COURSE_ACTIONS.copy.label}
      </ActionMenuItem>
      {bell ? (
        <WatchItem
          termId={termId}
          courseCode={courseCode}
          code={code}
          full={full}
        />
      ) : null}
    </ActionMenu>
  );
}

/**
 * The seat bell as a row (./seat-bell.tsx): what it does, then a press does
 * it. Signed out, and before a term's first watch, it opens in the sheet's
 * own pane instead, where the desktop's bell opens a popover.
 */
function WatchItem({
  termId,
  courseCode,
  code,
  full,
}: {
  termId: TermId;
  courseCode: CourseCode;
  code: SectionCode;
  full: boolean;
}) {
  const key = sectionKey(courseCode, code);
  const state = useSeatWatch(termId, key);
  const watches = useSeatWatchList();
  const watch = useMutation(watchSeatMutation());
  const stop = useMutation(stopWatchingMutation());
  const label = `${courseCode} ${code}`;
  const watching = state.kind === "watching";
  const icon = (
    <Bell
      aria-hidden="true"
      className={watching ? undefined : ICON}
      // Watching is the filled bell.
      fill={watching ? "currentColor" : "none"}
    />
  );
  const start = (
    <ActionMenuItem
      icon={icon}
      tooltip={watchLine(full)}
      disabled={watch.isPending || stop.isPending}
      onSelect={() => watch.mutate({ termId, sectionKey: key })}
    >
      Watch for a seat
    </ActionMenuItem>
  );
  switch (state.kind) {
    case "unavailable":
      return null;
    case "watching":
      return (
        <ActionMenuItem
          icon={icon}
          tooltip={watchLine(full)}
          disabled={watch.isPending || stop.isPending}
          onSelect={() => stop.mutate({ termId, sectionKey: key })}
        >
          Stop watching for a seat
        </ActionMenuItem>
      );
    case "signed-out":
      return (
        <ActionMenuSub
          label="Watch for a seat"
          hint={watchLine(full)}
          icon={icon}
          className="w-72"
        >
          <ActionMenuText>
            <WatchHeadline label={label} full={full} />
            <p className="mt-1">{SIGN_IN_TO_WATCH}</p>
          </ActionMenuText>
          <SignInMenuItem
            returnTo={currentPath()}
            from="seat-watch"
            onStart={() => rememberPendingWatch(termId, key)}
          />
        </ActionMenuSub>
      );
    case "none":
      // The term's first watch says what it does before it starts.
      return (watches ?? []).some((w) => w.termId === termId) ? (
        start
      ) : (
        <ActionMenuSub
          label="Watch for a seat"
          hint={watchLine(full)}
          icon={icon}
          className="w-80"
        >
          <ActionMenuText>
            <WatchHow label={label} full={full} />
          </ActionMenuText>
          <ActionMenuItem
            icon={icon}
            onSelect={() => watch.mutate({ termId, sectionKey: key })}
          >
            Start watching
          </ActionMenuItem>
          <ActionMenuLinkItem render={<Link to="/settings/notifications" />}>
            Change how alerts reach you
          </ActionMenuLinkItem>
        </ActionMenuSub>
      );
  }
}
