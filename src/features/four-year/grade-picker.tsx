import { cn } from "cn";
import { Check } from "lucide-react";
import { type KeyboardEvent, type RefObject, useRef, useState } from "react";
import {
  GRADE_GRID,
  GRADE_LETTERS,
  GRADE_MARKS,
  gradeMeaning,
  gradeStep,
  gradeTyped,
  isGradeKey,
} from "~/core/four-year/grade-grid";
import type { Grade } from "~/core/schema/transcript";
import { useIsMobile } from "~/hooks/use-media-query";
import { lazyComponent } from "~/lib/lazy-component";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  pressedOn,
} from "~/ui/popover";
import { MENU_ITEM, MENU_SEPARATOR } from "~/ui/popup";
import { RADIUS } from "~/ui/radius";

// The one grade picker (V3 §2.5): a grid the shape of the grades, a letter to
// a row and its + and - to either side, with the marks that carry no points
// under them. A course's row and its ⋯ open it, and so does the course's own
// panel: a popover on a desktop, a sheet on a phone. A press picks and
// closes; the change's toast has Undo.
//
// Its choices are radios, but Base UI's Radio picks as the arrows move, which
// would close this at the first one, and its Toolbar's arrows go one way
// (its only grid is the Combobox's, which needs a field to type in). So the
// roving focus here is its own, and where a key goes is core's
// (~/core/four-year/grade-grid).

const GradeSheet = lazyComponent(
  () => import("./grade-sheet").then((m) => m.GradeSheet),
  () => null,
  { Loading: null },
);

/** A finger's press on a grade: loads the phone's sheet ahead of its click. */
export function preloadGradeSheet(event: { pointerType: string }): void {
  if (event.pointerType === "touch") void GradeSheet.preload();
}

/** "Grade for CMSC216". */
const titleOf = (course: string) => `Grade for ${course}`;

export function GradePicker({
  course,
  grade,
  open,
  onOpenChange,
  onPick,
  anchor,
  focusBack,
}: {
  /** The course's code, for the picker's name. */
  course: string;
  grade: Grade | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The grade picked, or null for "No grade"; not called for the same one. */
  onPick: (grade: Grade | null) => void;
  /** What it opens by; a press on it is its own, to close it again. */
  anchor: RefObject<HTMLElement | null>;
  /** Where focus goes as it closes, asked for then. */
  focusBack: () => HTMLElement | null;
}) {
  const phone = useIsMobile();
  // Drawn from its first opening on: most are never opened, and a sheet
  // needs to be there still to slide away.
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  // The grade it opened on, kept while it closes: a first pick would add
  // the rows a set grade has, and grow the sheet as it slides away.
  const [shown, setShown] = useState(grade);
  if (open && shown !== grade) setShown(grade);
  const start = useRef<HTMLButtonElement>(null);
  const grid = (
    <GradeGrid
      grade={shown}
      follows={!phone}
      start={start}
      onPick={(picked) => {
        onOpenChange(false);
        if (picked !== grade) onPick(picked);
      }}
    />
  );
  if (!opened) return null;
  if (phone)
    return (
      <GradeSheet
        title={titleOf(course)}
        open={open}
        onOpenChange={onOpenChange}
        initialFocus={start}
        finalFocus={() => focusBack() ?? false}
      >
        {grid}
      </GradeSheet>
    );
  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        if (!next && pressedOn(anchor, details)) details.cancel();
        else onOpenChange(next);
      }}
    >
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        aria-label={titleOf(course)}
        align="end"
        initialFocus={start}
        finalFocus={() => focusBack() ?? true}
        className="w-56 p-1"
      >
        {grid}
      </PopoverContent>
    </Popover>
  );
}

function GradeGrid({
  grade,
  follows,
  start,
  onPick,
}: {
  grade: Grade | null;
  /**
   * The caption follows the pointer and the arrow keys. A finger does
   * neither, so on a phone it says the grade that's set, or isn't there.
   */
  follows: boolean;
  /** The cell focus starts on: the grade it has, or the first. */
  start: RefObject<HTMLButtonElement | null>;
  onPick: (grade: Grade | null) => void;
}) {
  const [at, setAt] = useState<Grade>(grade ?? "A+");
  // What the pointer is on, which the caption follows before the keyboard's.
  const [pointed, setPointed] = useState<Grade | null>(null);
  const cells = useRef(new Map<Grade, HTMLButtonElement>());
  const clear = useRef<HTMLButtonElement>(null);
  const said = follows ? (pointed ?? at) : grade;
  const go = (to: Grade) => cells.current.get(to)?.focus();

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if ((key === "Backspace" || key === "Delete") && grade !== null) {
      event.preventDefault();
      onPick(null);
      return;
    }
    const next = isGradeKey(key) ? gradeStep(at, key) : gradeTyped(at, key);
    if (next === null) return;
    // Taken: neither the list's arrows nor a tool's letter hears it.
    event.preventDefault();
    event.stopPropagation();
    setPointed(null);
    if (key === "ArrowDown" && next === at) clear.current?.focus();
    else go(next);
  };

  const cell = (g: Grade, className: string) => {
    const mark = GRADE_MARKS.some((m) => m === g);
    return (
      // biome-ignore lint/a11y/useSemanticElements: a press picks and closes; a native radio would pick as the arrows move
      <button
        key={g}
        ref={(el) => {
          if (el) cells.current.set(g, el);
          else cells.current.delete(g);
          if (g === (grade ?? GRADE_GRID[0])) start.current = el;
        }}
        type="button"
        role="radio"
        aria-checked={g === grade}
        aria-label={mark || g === "XF" ? `${g}, ${gradeMeaning(g)}` : g}
        tabIndex={g === at ? 0 : -1}
        onClick={() => onPick(g)}
        onFocus={() => setAt(g)}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") setPointed(g);
        }}
        onPointerLeave={() => setPointed(null)}
        className={cn(
          "relative flex h-8 select-none items-center justify-center transition-colors active:bg-hover aria-checked:bg-hover-weak aria-checked:font-medium max-md:h-11",
          RADIUS.row,
          mark
            ? "text-muted text-xs aria-checked:text-fg max-md:text-sm"
            : "text-sm",
          className,
        )}
      >
        {g}
        {g === grade ? (
          <Check
            aria-hidden="true"
            className="absolute top-1 right-1 size-3 text-muted"
          />
        ) : null}
      </button>
    );
  };

  return (
    <>
      <div
        role="radiogroup"
        aria-label="Grade"
        data-private=""
        onKeyDown={onKeyDown}
        // Fifteenths: three letters across, or five marks.
        className={cn(GLIDE_GROUP, "grid grid-cols-15 gap-y-0.5")}
      >
        <GlideFill />
        {GRADE_LETTERS.map((g) =>
          cell(g, g === "F" ? "col-span-5 col-start-6" : "col-span-5"),
        )}
        <div
          role="presentation"
          className={cn(MENU_SEPARATOR, "col-span-15 mx-0")}
        />
        {GRADE_MARKS.map((g) => cell(g, "col-span-3"))}
      </div>
      {/* Where it follows it's always a line, so nothing under it moves as
          it changes. The cells' own names say the marks' to a screen
          reader. */}
      {said === null ? null : (
        <p
          aria-hidden="true"
          data-grade-caption=""
          data-private=""
          className="tnum truncate px-2 py-1 text-muted text-xs"
        >
          {said}: {gradeMeaning(said)}
        </p>
      )}
      {grade === null ? null : (
        <>
          <div role="presentation" className={cn(MENU_SEPARATOR, "mx-0")} />
          <div className={GLIDE_GROUP}>
            <GlideFill />
            <button
              ref={clear}
              type="button"
              onClick={() => onPick(null)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowUp") return;
                event.preventDefault();
                event.stopPropagation();
                go(at);
              }}
              className={cn(MENU_ITEM, "active:bg-hover")}
            >
              No grade
            </button>
          </div>
        </>
      )}
    </>
  );
}
