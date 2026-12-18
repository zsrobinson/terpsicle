import { cn } from "cn";
import {
  BookmarkPlus,
  Copy,
  Ellipsis,
  Palette,
  PanelRightOpen,
  Trash2,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import {
  COURSE_COLOR_LABELS,
  COURSE_PALETTE,
  paintedColor,
} from "~/core/color";
import type { CourseCode, CourseColor, SectionCode } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { setCourseColor } from "~/features/schedule/actions";
import { copyText } from "~/features/share/clipboard";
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
import { noteToast } from "~/ui/toast";
import { COURSE_ACTIONS } from "./action-names";
import { bookmarkInstead, openCourse, removeCourse } from "./actions";

// A course's actions: its row's ⋯ and right click in Courses, and a right
// click (or a long press) on its blocks in the calendar.

/** What a placed course's menu acts on: its section and its color. */
export interface Placed {
  sectionCode: SectionCode;
  color: CourseColor;
}

/** A course's menu is titled for it: "CMSC131 · 0101" once placed. */
function menuTitle(courseCode: CourseCode, placed: Placed | null): string {
  return placed ? `${courseCode} · ${placed.sectionCode}` : courseCode;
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
        icon={<PanelRightOpen aria-hidden className={ICON} />}
        tooltip={COURSE_ACTIONS.sections.tooltip(courseCode)}
        onSelect={() => openCourse(courseCode)}
      >
        {placed ? COURSE_ACTIONS.sections.label : "Pick a section"}
      </ActionMenuItem>
      {placed ? (
        <>
          <ActionMenuSub
            label={COURSE_ACTIONS.color.label}
            icon={<Palette aria-hidden className={ICON} />}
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
            icon={<BookmarkPlus aria-hidden className={ICON} />}
            tooltip={COURSE_ACTIONS.bookmark.tooltip(courseCode)}
            onSelect={() => {
              bookmarkInstead(courseCode, "menu");
            }}
          >
            {COURSE_ACTIONS.bookmark.label}
          </ActionMenuItem>
          <ActionMenuItem
            icon={<Copy aria-hidden className={ICON} />}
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
        icon={<Trash2 aria-hidden className={ICON} />}
        tooltip={COURSE_ACTIONS.remove.tooltip(courseCode)}
        onSelect={() => {
          removeCourse(courseCode, "menu", { inPlace });
        }}
      >
        {COURSE_ACTIONS.remove.label}
      </ActionMenuItem>
    </>
  );
}

/** For Testudo's registration form, which asks for the section by number. */
async function copySectionNumber(
  courseCode: CourseCode,
  sectionCode: SectionCode,
): Promise<void> {
  if (await copyText(sectionCode))
    noteToast(`Copied ${courseCode}'s section number, ${sectionCode}`, {
      id: "clipboard",
    });
}
