import { cn } from "cn";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { COURSE_PALETTE, paintedColor } from "~/core/color";
import type { CourseCode, CourseColor } from "~/core/schema";
import { COURSE_ACTIONS } from "~/features/courses/action-names";
import { bookmarkInstead, removeCourse } from "~/features/courses/actions";
import { Swatch } from "~/features/courses/color-picker";
import { setCourseColor } from "~/features/schedule/actions";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  pressedOn,
} from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { quietTooltips, WithTooltip } from "~/ui/tooltip";

// A class block's tool strip (8B, the owner's pick, 2026-12-07): a click on
// a class on the calendar pops a small strip from the block with its quick
// actions, Sections, Color, Bookmark instead and Remove, instead of swapping
// the sidebar under you. They're the block's right-click menu's actions,
// by the same names in the same order (courses/action-names). Sections opens the full details there. The names slide
// open on hover like the top bar's marks, and one hover fill glides between
// them (4B). Phones keep a tap going straight to the course, with its long
// press menu for the rest.

/** How long after the pointer leaves the strip before the names close. */
const LINGER_MS = 200;

type Tool = {
  key: string;
  label: string;
  tooltip: string;
  icon: LucideIcon;
  run: () => void;
};

export function BlockTools({
  anchor,
  courseCode,
  color,
  placed,
  onSections,
  onClose,
}: {
  /** The class block it pops from. */
  anchor: RefObject<HTMLElement | null>;
  courseCode: CourseCode;
  color: CourseColor;
  /** A section is picked, so it can be bookmarked instead. */
  placed: boolean;
  onSections: () => void;
  onClose: () => void;
}) {
  const [palette, setPalette] = useState(false);
  // The strip unmounts as it closes, so focus that was in it goes back to
  // the block here, as a closing popup's would.
  const closeBack = () => {
    quietTooltips();
    anchor.current?.focus({ preventScroll: true });
    onClose();
  };
  const tools: Tool[] = [
    {
      key: "sections",
      label: COURSE_ACTIONS.sections.label,
      tooltip: COURSE_ACTIONS.sections.tooltip(courseCode),
      icon: COURSE_ACTIONS.sections.icon,
      run: () => {
        // From the block, so the course's details see it as their opener:
        // Esc there brings focus back to the block, as before the strip.
        quietTooltips();
        anchor.current?.focus({ preventScroll: true });
        onSections();
        onClose();
      },
    },
    {
      key: "color",
      label: COURSE_ACTIONS.color.label,
      tooltip: COURSE_ACTIONS.color.tooltip(courseCode),
      icon: COURSE_ACTIONS.color.icon,
      run: () => setPalette(true),
    },
    ...(placed
      ? [
          {
            key: "bookmark",
            label: COURSE_ACTIONS.bookmark.label,
            tooltip: COURSE_ACTIONS.bookmark.tooltip(courseCode),
            icon: COURSE_ACTIONS.bookmark.icon,
            run: () => {
              onClose();
              bookmarkInstead(courseCode, "menu");
            },
          },
        ]
      : []),
    {
      key: "remove",
      label: COURSE_ACTIONS.remove.label,
      tooltip: COURSE_ACTIONS.remove.tooltip(courseCode),
      icon: COURSE_ACTIONS.remove.icon,
      run: () => {
        onClose();
        removeCourse(courseCode, "menu", { inPlace: true });
      },
    },
  ];

  return (
    <Popover
      open
      onOpenChange={(open, details) => {
        if (open) return;
        // A press on the block itself toggles the strip: its click closes it.
        if (pressedOn(anchor, details)) {
          details.cancel();
          return;
        }
        if (details.reason === "escape-key") closeBack();
        else onClose();
      }}
    >
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        side="bottom"
        // 4px under the block, to the next whole pixel, and from its start's
        // next whole pixel: a block's edges fall where its times do, and the
        // strip and its buttons sat on half pixels (y 190.5, review round
        // 11).
        sideOffset={() => 4 + toWhole(anchor.current, "bottom")}
        alignOffset={() => toWhole(anchor.current, "left")}
        aria-label={`${courseCode} tools`}
        finalFocus={anchor}
        // As wide as its tools, growing as their names open: the kit's
        // popover is a fixed 288px, which left the four icons in a long
        // empty box and squeezed the names once they were all open.
        className="w-auto p-1"
      >
        {palette ? (
          <div className="flex items-center gap-1">
            <WithTooltip label="Back to the tools">
              <button
                type="button"
                aria-label="Back to the tools"
                onClick={() => setPalette(false)}
                className={cn(
                  "flex size-7 items-center justify-center text-muted hover:bg-hover hover:text-fg",
                  RADIUS.control,
                )}
              >
                <ChevronLeft size={14} aria-hidden />
              </button>
            </WithTooltip>
            <fieldset
              aria-label={`${courseCode} colors`}
              className="flex items-center gap-1 pr-1"
            >
              {COURSE_PALETTE.map((c) => (
                <Swatch
                  key={c}
                  color={c}
                  selected={c === paintedColor(color)}
                  onPick={() => {
                    setCourseColor(courseCode, c);
                    closeBack();
                  }}
                />
              ))}
            </fieldset>
          </div>
        ) : (
          <Strip courseCode={courseCode} tools={tools} />
        )}
      </PopoverContent>
    </Popover>
  );
}

/** How far `el`'s `edge` is from the next whole pixel. */
function toWhole(el: Element | null, edge: "bottom" | "left"): number {
  const at = el?.getBoundingClientRect()[edge] ?? 0;
  return Math.ceil(at - 0.001) - at;
}

/**
 * The tools in a row. A tool's name opens under the pointer or the
 * keyboard's focus. As with the top bar's marks, a name grows only to its
 * right, so the tool under the pointer never moves: the ones after it close
 * at once, the ones before it only once the pointer leaves the strip.
 */
function Strip({
  courseCode,
  tools,
}: {
  courseCode: CourseCode;
  tools: Tool[];
}) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const linger = useRef(0);
  useEffect(() => () => clearTimeout(linger.current), []);

  const point = (index: number) => {
    clearTimeout(linger.current);
    setOpen((was) => {
      if (was.has(index) && ![...was].some((i) => i > index)) return was;
      return new Set([...[...was].filter((i) => i < index), index]);
    });
  };

  return (
    <div
      role="toolbar"
      aria-label={`${courseCode} tools`}
      className={cn("flex items-center gap-0.5", GLIDE_GROUP)}
      onPointerLeave={(e) => {
        if (e.pointerType === "touch") return;
        linger.current = window.setTimeout(() => setOpen(new Set()), LINGER_MS);
      }}
      onKeyDown={(e) => {
        // Arrow keys move along the strip, as in any toolbar.
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const buttons = [
          ...e.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
        ];
        const at = buttons.indexOf(e.target as HTMLButtonElement);
        if (at < 0) return;
        e.preventDefault();
        const step = e.key === "ArrowRight" ? 1 : -1;
        buttons[(at + step + buttons.length) % buttons.length]?.focus();
      }}
    >
      <GlideFill />
      {tools.map((tool, index) => {
        const Icon = tool.icon;
        const shown = open.has(index);
        return (
          <WithTooltip key={tool.key} label={tool.tooltip} side="bottom">
            <button
              type="button"
              data-tool={tool.key}
              data-open={shown ? "" : undefined}
              onClick={tool.run}
              onPointerMove={(e) => {
                if (e.pointerType !== "touch") point(index);
              }}
              onFocus={(e) => {
                if (e.currentTarget.matches(":focus-visible")) point(index);
              }}
              className={cn(
                "flex h-7 shrink-0 items-center px-1.5 font-medium text-xs transition-colors",
                RADIUS.control,
                "text-muted hover:text-fg",
              )}
            >
              {/* 16px, in its 6px each side: 28px square, as every icon
                  button (27 × 28). */}
              <Icon size={16} aria-hidden />
              {/* Clipped, never hidden: it's still the button's name. */}
              <span
                data-tool-name=""
                className={cn(
                  "grid transition-[grid-template-columns,opacity] duration-(--dur-base) ease-out",
                  shown
                    ? "grid-cols-[1fr] opacity-100"
                    : "grid-cols-[0fr] opacity-0",
                )}
              >
                <span className="overflow-hidden">
                  <span className="block w-whole whitespace-nowrap pr-0.5 pl-1.5">
                    {tool.label}
                  </span>
                </span>
              </span>
            </button>
          </WithTooltip>
        );
      })}
    </div>
  );
}
