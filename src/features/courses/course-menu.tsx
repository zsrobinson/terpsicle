import { cn } from "cn";
import { Ellipsis } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import {
  COURSE_COLOR_LABELS,
  COURSE_PALETTE,
  paintedColor,
} from "~/core/color";
import type { CourseCode, CourseColor, SectionCode } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { setCourseColor } from "~/features/schedule/actions";
import { focusMovedRow, focusPastRow } from "~/lib/focus-once-drawn";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuSub,
} from "~/ui/action-menu";
import { buttonVariants } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { COURSE_ACTIONS } from "./action-names";
import { bookmarkInstead, openSections, removeCourse } from "./actions";
import { copySectionNumber } from "./copy-section";
import { SectionName } from "./section-name";

// A course's actions: its row's ⋯ and right click in Courses, and a right
// click (or a long press) on its blocks in the calendar.

/** What a placed course's menu acts on: its section and its color. */
export interface Placed {
  sectionCode: SectionCode;
  color: CourseColor;
}

/** A course's row in Courses, where focus goes to it (~/lib/focus-once-drawn). */
export const courseRowId = (courseCode: CourseCode) => `course:${courseCode}`;

/** A course's menu is titled for it: "CMSC131 0101" once placed. */
function menuTitle(courseCode: CourseCode, placed: Placed | null) {
  return (
    <SectionName courseCode={courseCode} sectionCode={placed?.sectionCode} />
  );
}

/** The row's ⋯ button: the same actions as its right-click menu. */
export function CourseMenu({
  courseCode,
  placed,
}: {
  courseCode: CourseCode;
  placed: Placed | null;
}) {
  return (
    <ActionMenu
      title={menuTitle(courseCode, placed)}
      tooltip={`Actions for ${courseCode}`}
      align="end"
      trigger={
        <button
          type="button"
          aria-label={`Actions for ${courseCode}`}
          data-row-of={courseRowId(courseCode)}
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-xs" }),
            // Above the row's button, which covers the whole row.
            "relative z-10 text-muted",
          )}
        >
          <Ellipsis className="size-4" aria-hidden />
        </button>
      }
    >
      <MenuItems courseCode={courseCode} placed={placed} />
    </ActionMenu>
  );
}

/** A row with its ⋯'s actions on a right click too. */
export function WithCourseMenu({
  courseCode,
  placed,
  children,
}: {
  courseCode: CourseCode;
  placed: Placed | null;
  children: ReactElement;
}) {
  return (
    <ActionContextMenu target={children} title={menuTitle(courseCode, placed)}>
      <MenuItems courseCode={courseCode} placed={placed} />
    </ActionContextMenu>
  );
}

/**
 * A placed course's menu on anything that shows it (the calendar's blocks):
 * a right click, or a long press on a phone, opens the same actions as its
 * row's ⋯ in the Courses tab. The trigger adds no box of its own.
 */
export function CourseContextMenu({
  courseCode,
  sectionCode,
  color,
  children,
}: {
  courseCode: CourseCode;
  sectionCode: SectionCode;
  color: CourseColor;
  children: ReactNode;
}) {
  const placed = { sectionCode, color };
  return (
    <ActionContextMenu
      target={<div className="contents">{children}</div>}
      title={menuTitle(courseCode, placed)}
    >
      <MenuItems courseCode={courseCode} placed={placed} inPlace />
    </ActionContextMenu>
  );
}

const ICON = "text-muted";

/**
 * A course's actions, the same in its ⋯ menu and its right-click menu (and,
 * but for Copy section number, the calendar's tool strip; ./action-names).
 */
function MenuItems({
  courseCode,
  placed,
  inPlace = false,
}: {
  courseCode: CourseCode;
  placed: Placed | null;
  /** On the calendar: Remove leaves an outline with Undo in the class's slot. */
  inPlace?: boolean;
}) {
  return (
    <>
      <ActionMenuItem
        icon={<COURSE_ACTIONS.sections.icon aria-hidden className={ICON} />}
        tooltip={COURSE_ACTIONS.sections.tooltip(courseCode)}
        onSelect={() => openSections(courseCode)}
      >
        {placed ? COURSE_ACTIONS.sections.label : "Pick a section"}
      </ActionMenuItem>
      {placed ? (
        <>
          <ActionMenuSub
            label={COURSE_ACTIONS.color.label}
            icon={<COURSE_ACTIONS.color.icon aria-hidden className={ICON} />}
          >
            <ActionMenuRadioGroup
              value={paintedColor(placed.color)}
              onValueChange={(next) => {
                const color = COURSE_PALETTE.find((c) => c === next);
                if (color) setCourseColor(courseCode, color);
              }}
            >
              {COURSE_PALETTE.map((c) => (
                <ActionMenuRadioItem
                  key={c}
                  value={c}
                  icon={
                    <span
                      aria-hidden
                      className={cn("size-2.5", RADIUS.dot)}
                      style={dotStyle(c)}
                    />
                  }
                >
                  {COURSE_COLOR_LABELS[c]}
                </ActionMenuRadioItem>
              ))}
            </ActionMenuRadioGroup>
          </ActionMenuSub>
          <ActionMenuItem
            icon={<COURSE_ACTIONS.bookmark.icon aria-hidden className={ICON} />}
            tooltip={COURSE_ACTIONS.bookmark.tooltip(courseCode)}
            onSelect={() => {
              if (!inPlace) focusMovedRow(courseRowId(courseCode));
              bookmarkInstead(courseCode, "menu");
            }}
          >
            {COURSE_ACTIONS.bookmark.label}
          </ActionMenuItem>
          <ActionMenuItem
            icon={<COURSE_ACTIONS.copy.icon aria-hidden className={ICON} />}
            tooltip={COURSE_ACTIONS.copy.tooltip()}
            onSelect={() => {
              void copySectionNumber(courseCode, placed.sectionCode);
            }}
          >
            {COURSE_ACTIONS.copy.label}
          </ActionMenuItem>
        </>
      ) : null}
      <ActionMenuSeparator />
      <ActionMenuItem
        icon={<COURSE_ACTIONS.remove.icon aria-hidden className={ICON} />}
        tooltip={COURSE_ACTIONS.remove.tooltip(courseCode)}
        onSelect={() => {
          // The last one leaves "Add a course".
          if (!inPlace)
            focusPastRow(courseRowId(courseCode), () =>
              document.querySelector<HTMLElement>("[data-add-row]"),
            );
          removeCourse(courseCode, "menu", { inPlace });
        }}
      >
        {COURSE_ACTIONS.remove.label}
      </ActionMenuItem>
    </>
  );
}
