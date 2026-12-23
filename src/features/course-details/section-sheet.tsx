import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRightLeft, Bell, Minus, Plus, Settings } from "lucide-react";
import { type ButtonHTMLAttributes, type ReactElement, useEffect } from "react";
import {
  type CourseCode,
  type Section,
  type SectionCode,
  sectionKey,
  type TermId,
} from "~/core/schema";
import { TESTUDO_NO_TIMES } from "~/core/time";
import {
  rememberPendingWatch,
  stopWatchingMutation,
  useSeatWatch,
  watchSeatMutation,
} from "~/features/alerts/seat-watches";
import { currentPath } from "~/features/auth/current-path";
import { SignInMenuItem } from "~/features/auth/sign-in-menu-item";
import { COURSE_ACTIONS } from "~/features/courses/action-names";
import { removeCourse } from "~/features/courses/actions";
import { copySectionNumber } from "~/features/courses/copy-section";
import { SectionName } from "~/features/courses/section-name";
import { switchSection } from "~/features/schedule/actions";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { lazyComponent } from "~/lib/lazy-component";
import { useSeatWatchList } from "~/state/query/seat-watches";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuSub,
  ActionMenuText,
} from "~/ui/action-menu";
import { signInToWatch, watchLine } from "./watch-words";
import { meetingWords } from "./words";

// On a touch screen, what a tap on a section's row opens: the kit's menu (a
// sheet of rows on a phone), with the actions a mouse finds on the row's
// hover, so the row itself keeps one button (docs/RULES.md §8). Its own
// chunk, so a menu's code loads with the first tap, not with course details
// (scripts/check-bundle.ts).

const ICON = "text-muted";

/**
 * What a term's first watch does. In its own chunk, which brings the
 * notification settings with it: only a first watch asks for them.
 */
const WatchHow = lazyComponent(
  () => import("./watch-explainer").then((m) => m.WatchHow),
  WatchInALine,
  { Loading: WatchInALine },
);

/** The same, in a line, until the rest is here. */
function WatchInALine({ full }: { full: boolean }) {
  return <p>{watchLine(full)}.</p>;
}

export interface SectionSheetProps {
  /** The row's button. */
  trigger: ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>;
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
  const eastern = useEasternLabel();
  const placed = code === placedCode;
  return (
    <ActionMenu
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      tooltip={null}
      title={<SectionName courseCode={courseCode} sectionCode={code} />}
      description={
        meetings.length === 0
          ? TESTUDO_NO_TIMES
          : meetings.map((m, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a section's meetings keep their order
              <span key={i} className="block">
                {meetingWords(m, { eastern })}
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
          tooltip="You won't hear when a seat opens"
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
            <p>{signInToWatch(full)}</p>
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
        <FirstWatch
          full={full}
          icon={icon}
          onWatch={() => watch.mutate({ termId, sectionKey: key })}
        />
      );
  }
}

/** The term's first watch: what it does, then the row that starts it. */
function FirstWatch({
  full,
  icon,
  onWatch,
}: {
  full: boolean;
  icon: ReactElement;
  onWatch: () => void;
}) {
  // Fetched as the sheet opens, so the pane has its words when it's tapped.
  useEffect(() => void WatchHow.preload(), []);
  return (
    <ActionMenuSub
      label="Watch for a seat"
      hint={watchLine(full)}
      icon={icon}
      className="w-80"
    >
      <ActionMenuText>
        <WatchHow full={full} />
      </ActionMenuText>
      <ActionMenuItem icon={icon} onSelect={onWatch}>
        Start watching
      </ActionMenuItem>
      <ActionMenuLinkItem
        icon={<Settings aria-hidden="true" className={ICON} />}
        render={<Link to="/settings/notifications" />}
      >
        Change how we let you know
      </ActionMenuLinkItem>
    </ActionMenuSub>
  );
}
