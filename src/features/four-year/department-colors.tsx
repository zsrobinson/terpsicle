import { cn } from "cn";
import { RotateCcw } from "lucide-react";
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useMemo,
} from "react";
import {
  COURSE_COLOR_LABELS,
  COURSE_PALETTE,
  courseColorTokens,
  paintedColor,
} from "~/core/color";
import {
  departmentColorOverrides,
  departmentColors,
  entryDepartment,
  withDepartmentColor,
} from "~/core/four-year/department-colors";
import type { CourseColor, DeptCode } from "~/core/schema";
import type { FourYearEntry } from "~/core/schema/four-year";
import { saveSyncedPrefs, useSyncedPrefs } from "~/features/prefs/synced-prefs";
import {
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { RADIUS } from "~/ui/radius";
import { useModel } from "./model";

/**
 * A department's dot, from the palette's dot token. Plan's own copy of the
 * scheduler's `dotStyle` (calendar/tint.ts), which /plan may not load
 * (scripts/check-bundle.ts).
 */
export function dotStyle(color: CourseColor): CSSProperties {
  return { backgroundColor: `var(--${courseColorTokens(color).dot})` };
}

// Department colors on the semesters (docs/decisions.md, "Department colors:
// your picks follow you, the rest are worked out"): a dot before each row's
// code, never a stripe down its edge. The board reads the colors once and
// hands them down; the legend and a row's menu change one with the same
// items, written once here.

export type DepartmentColorsValue = {
  /** Every department in the plan, most rows first (`departmentColors`). */
  readonly colors: ReadonlyMap<DeptCode, CourseColor>;
  /** The departments whose color you picked. */
  readonly picked: ReadonlySet<DeptCode>;
};

const EMPTY: DepartmentColorsValue = { colors: new Map(), picked: new Set() };
const DepartmentColorsContext = createContext<DepartmentColorsValue>(EMPTY);

/** Works out the plan's department colors from the doc and your picks. */
export function DepartmentColorsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { doc } = useModel();
  // Null while the page hydrates: the worked-out colors until it reads.
  const prefs = useSyncedPrefs();
  const value = useMemo(() => {
    const overrides = prefs ? departmentColorOverrides(prefs) : {};
    return {
      colors: departmentColors(doc, overrides),
      picked: new Set(Object.keys(overrides)),
    };
  }, [doc, prefs]);
  return (
    <DepartmentColorsContext.Provider value={value}>
      {children}
    </DepartmentColorsContext.Provider>
  );
}

export function useDepartmentColors(): DepartmentColorsValue {
  return useContext(DepartmentColorsContext);
}

/** Picks a department's color, or with null puts it back to the worked-out one. */
export function setDepartmentColor(
  dept: DeptCode,
  color: CourseColor | null,
): void {
  void saveSyncedPrefs((prefs) => withDepartmentColor(prefs, dept, color));
}

/**
 * The department's dot. A placeholder's is hollow, like its dashed edge
 * used to be; an entry with no department keeps the dot's room, so codes
 * line up down a semester.
 */
/** The department color of a row's entry, if its department has one. */
export function useEntryColor(entry: FourYearEntry): CourseColor | undefined {
  const { colors } = useDepartmentColors();
  const dept = entryDepartment(entry);
  return dept === null ? undefined : colors.get(dept);
}

export function DepartmentDot({
  entry,
  className,
}: {
  entry: FourYearEntry;
  className?: string;
}) {
  const color = useEntryColor(entry);
  const hollow = entry.kind === "wildcard";
  return (
    <span
      aria-hidden="true"
      data-dept-color={color}
      className={cn(
        "block size-2 shrink-0",
        RADIUS.dot,
        hollow && color && "border-[1.5px]",
        className,
      )}
      style={
        color
          ? hollow
            ? { borderColor: dotStyle(color).backgroundColor }
            : dotStyle(color)
          : undefined
      }
    />
  );
}

/** A palette color's dot, for a menu's rows. */
export function ColorDot({ color }: { color: CourseColor }) {
  return (
    <span
      aria-hidden="true"
      className={cn("block size-3 shrink-0", RADIUS.dot)}
      style={dotStyle(color)}
    />
  );
}

/**
 * The palette colors and "Reset to automatic", for an action menu (the
 * legend's) or a submenu (a row's "Color for CMSC").
 */
export function DepartmentColorItems({ dept }: { dept: DeptCode }) {
  const { colors, picked } = useDepartmentColors();
  const current = colors.get(dept);
  return (
    <>
      <ActionMenuRadioGroup
        value={current === undefined ? "" : paintedColor(current)}
        onValueChange={(value) => {
          const color = COURSE_PALETTE.find((c) => c === value);
          if (color) setDepartmentColor(dept, color);
        }}
      >
        {COURSE_PALETTE.map((color) => (
          <ActionMenuRadioItem
            key={color}
            value={color}
            icon={
              // In an icon's 16px box, so the words start at one x with
              // Reset's (docs/RULES.md, K5).
              <span className="flex size-4 shrink-0 items-center justify-center">
                <ColorDot color={color} />
              </span>
            }
          >
            {COURSE_COLOR_LABELS[color]}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
      <ActionMenuSeparator />
      <ActionMenuItem
        disabled={!picked.has(dept)}
        // An icon like the colors' dots, so its words start where theirs
        // do (docs/RULES.md, K5).
        icon={<RotateCcw aria-hidden="true" />}
        tooltip="The color Plan works out from your plan"
        onSelect={() => setDepartmentColor(dept, null)}
      >
        Reset to automatic
      </ActionMenuItem>
    </>
  );
}
