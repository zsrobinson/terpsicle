import { cn } from "cn";
import {
  Fragment,
  type KeyboardEvent,
  memo,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CatalogIndex } from "~/core/catalog";
import {
  type ClassTime,
  choiceKey,
  chosenCourses,
  freeWeekdays,
  hasChoices,
  NO_CHOICE,
  type ResultFact,
  type ResultFacts,
  tellApart,
} from "~/core/generate/describe";
import { preferenceMark, preferenceOf } from "~/core/generate/preferences";
import type {
  CourseCode,
  CourseColor,
  GeneratedPlan,
  GenerateRequest,
  GenerateResult,
  Plan,
} from "~/core/schema";
import { openDrill } from "~/features/schedule/schedule-nav";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { useGenerateRun } from "~/state/generate-run-store";
import { type PlanPreview, useUi } from "~/state/ui-store";
import { Button } from "~/ui/button";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PhraseLine, WrappingPhrase } from "~/ui/phrase-line";
import { pointerMoved } from "~/ui/pointer";
import { ROW_GAP } from "~/ui/row-gap";
import { Select, SelectContent, SelectItem, SelectTrigger } from "~/ui/select";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { SETTING_FIELD, SettingRow } from "./filter-fields";
import {
  classWhen,
  freeDaysLabel,
  optionLabel,
  optionWarnings,
  problemCounts,
  spanLabel,
  unfitWildcardNote,
  wildcardNote,
} from "./labels";
import { MiniWeek } from "./mini-week";
import { useOptionProblems } from "./option-problems";
import { coursesOf } from "./save";

// The ranked list (SPEC §3.9; PRODUCT-MODEL /schedule/generate): a row per
// schedule, every one built the same (`tellApart`): its days and hours, then
// on one line when the classes meet that tell it from the others with those
// hours, the number it's ranked by, and the courses it took where that
// varies. What every schedule shares is said once, over the list. Pointing at a
// row, or arrowing to it, previews it on the calendar. The row opens its
// details, where it's added.

const PAGE = 50;
const ANY = "any";
/** A result that took none of the courses left open. */
const NO_OPTIONAL = "No optional courses";

type Row = {
  result: GeneratedPlan;
  rank: number;
  facts: ResultFacts;
  /** The filter this row falls under: its chosen courses, or NO_CHOICE. */
  choiceKey: string;
};

export function Results({
  request,
  result,
  index,
  colors,
  plan,
  termName,
  refreshing = false,
  prefer,
}: {
  request: GenerateRequest;
  result: GenerateResult;
  index: CatalogIndex;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  plan: Plan | null;
  termName: string;
  /** A chip changed: these are about to be replaced. */
  refreshing?: boolean;
  /** Prefer's own setting, over the list it puts in order. */
  prefer: ReactNode;
}) {
  const [shown, setShown] = useState(PAGE);
  const filter = useGenerateRun((s) => s.include);
  const { results } = result;
  const eastern = useEasternLabel();
  // The ranking these came from, not Prefer's latest: the marks explain
  // this order until the new one lands.
  const ranked = preferenceOf(request.rankBy);

  const rows = useMemo(
    (): Row[] =>
      results.map((r, i) => {
        const chosen = chosenCourses(r, request.items);
        // What the person left open: the pick-N and optional courses it
        // takes, then the course each wildcard took.
        const included = [...chosen, ...r.filled.map((f) => f.courseCode)];
        return {
          result: r,
          rank: i + 1,
          facts: {
            courses:
              hasChoices(request.items) || result.wildcards.length > 0
                ? included
                : null,
            shape: [
              freeDaysLabel(freeWeekdays(r, index), r.stats),
              spanLabel(r.stats, eastern),
            ].join(" · "),
            mark: preferenceMark(ranked, r.breakdown, r.stats).words,
          },
          choiceKey: choiceKey(r, request.items),
        };
      }),
    [results, result.wildcards, request, index, ranked, eastern],
  );
  // "Includes" filters: one per combination of pick-N and optional courses
  // the results take, when there's more than one.
  const choices = useMemo(() => {
    if (!hasChoices(request.items)) return [];
    const counts = new Map<string, number>();
    for (const row of rows)
      counts.set(row.choiceKey, (counts.get(row.choiceKey) ?? 0) + 1);
    return counts.size > 1 ? [...counts] : [];
  }, [rows, request.items]);
  // Courses the person offered as choices that no plan could fit, so their
  // absence from the filters isn't a mystery.
  const unfit = useMemo(() => {
    const placed = new Set(
      results.flatMap((r) => r.sections.map((k) => k.split("-")[0])),
    );
    return request.items.flatMap((item) =>
      item.kind === "pick"
        ? item.courses
            .map((c) => c.courseCode)
            .filter((code) => !placed.has(code))
        : [],
    );
  }, [results, request.items]);
  // What each wildcard had to choose from, when that needs saying.
  const notes = useMemo(() => {
    const filled = new Set(
      results.flatMap((r) => r.filled.map((f) => f.wildcard)),
    );
    return result.wildcards.flatMap((report) => {
      const note =
        wildcardNote(report, termName) ??
        (filled.has(report.wildcard) ? null : unfitWildcardNote(report));
      return note ? [{ id: report.wildcard, note }] : [];
    });
  }, [results, result.wildcards, termName]);
  const visible = useMemo(
    () => (filter === null ? rows : rows.filter((r) => r.choiceKey === filter)),
    [rows, filter],
  );
  const told = useMemo(
    () =>
      tellApart(
        visible.map((r) => ({ sections: r.result.sections, facts: r.facts })),
        index,
      ),
    [visible, index],
  );
  const check = useOptionProblems(request.termId);
  const counts = useMemo(
    () =>
      visible
        .slice(0, shown)
        .map(({ result }) => problemCounts(check(coursesOf(result, request)))),
    [visible, shown, check, request],
  );
  const [best] = visible;
  const more = visible.length - shown;
  // Arrowing (or Tab) moves between rows and previews each one; a plain focus
  // (Esc back from the details) doesn't, so the preview leaves with them.
  const arrowing = useRef(false);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = [
      ...e.currentTarget.querySelectorAll<HTMLElement>("[data-result-open]"),
    ];
    const focused = document.activeElement;
    const at = focused instanceof HTMLElement ? buttons.indexOf(focused) : -1;
    if (at === -1) return;
    const next = buttons[at + (e.key === "ArrowDown" ? 1 : -1)];
    e.preventDefault();
    if (!next) return;
    arrowing.current = true;
    next.focus();
    arrowing.current = false;
  };

  return (
    <>
      <div className="px-4 pt-2">
        {prefer}
        {choices.length > 0 ? (
          <IncludeSetting
            choices={choices}
            total={rows.length}
            value={filter}
            onChange={(include) => useGenerateRun.setState({ include })}
          />
        ) : null}
      </div>
      {unfit.length > 0 ? (
        <p className="px-4 pt-2 pb-2 text-muted text-xs">
          No schedule fits <span className="ident">{unfit.join(", ")}</span>{" "}
          with the rest of your courses.
        </p>
      ) : null}
      {notes.map(({ id, note }) => (
        <p
          key={id}
          data-testid="wildcard-note"
          className="px-4 pt-2 pb-2 text-muted text-xs"
        >
          {note}
        </p>
      ))}
      {best && told.shared.length > 0 ? (
        <div
          data-testid="results-shared"
          className="tnum overflow-hidden px-4 pt-2 text-muted text-xs"
        >
          <PhraseLine
            phrases={told.shared.map((kind, i) => (
              <WrappingPhrase key={kind}>
                {i === 0 ? "All: " : null}
                <FactWords
                  kind={kind}
                  mark={best.facts.mark}
                  courses={best.facts.courses ?? []}
                />
              </WrappingPhrase>
            ))}
          />
        </div>
      ) : null}
      <RowList
        as="ul"
        divided
        aria-label="Generated schedules"
        aria-busy={refreshing}
        onKeyDown={onKeyDown}
        className={cn(
          "mt-2 transition-opacity",
          // The last results stay put, dimmed, while a re-run finishes: the
          // list never blinks empty.
          refreshing && "opacity-60",
        )}
      >
        {visible.slice(0, shown).map((row, i) => (
          <ResultRow
            key={row.result.id}
            row={row}
            full={counts[i]?.full ?? 0}
            problems={counts[i]?.problems ?? 0}
            classes={told.rows[i]?.classes ?? []}
            says={told.rows[i]?.facts ?? []}
            courses={told.rows[i]?.courses ?? []}
            request={request}
            index={index}
            colors={colors}
            plan={plan}
            arrowing={arrowing}
          />
        ))}
      </RowList>
      {more > 0 ? (
        <div className="px-4 py-2">
          <WithTooltip label="The list is best first">
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-xs"
              onClick={() => setShown((n) => n + PAGE)}
            >
              Show {Math.min(more, PAGE)} more
            </Button>
          </WithTooltip>
        </div>
      ) : null}
    </>
  );
}

/**
 * "Best of 12,400 combinations", for the results' header: only when there
 * were more than the list keeps (the kept best are merged by week, so the
 * count can be under the cap, and "best 200" would jar).
 */
export function BestOf({
  request,
  result,
}: {
  request: GenerateRequest;
  result: GenerateResult;
}) {
  if (!result.capped && !result.truncated) return <>All that fit</>;
  return (
    <WithTooltip
      label={`These are the best ${request.limits.maxResults} of ${result.totalFound.toLocaleString()} combinations${result.truncated ? " found before the search stopped" : ""}, with the same weeks merged. Add filters to narrow them down.`}
    >
      <span className="tnum whitespace-nowrap">
        Best of {result.totalFound.toLocaleString()}
        {result.truncated ? "+" : ""}
      </span>
    </WithTooltip>
  );
}

/**
 * Which of the courses left open the listed schedules take: one setting
 * under Prefer, in the same two columns.
 */
function IncludeSetting({
  choices,
  total,
  value,
  onChange,
}: {
  choices: readonly (readonly [string, number])[];
  total: number;
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const id = useId();
  const words = (key: string) => (key === NO_CHOICE ? "None" : key);
  return (
    <SettingRow label="Includes" htmlFor={id}>
      <Select
        value={value ?? ANY}
        onValueChange={(v) => onChange(v === ANY ? null : v)}
      >
        <SelectTrigger
          id={id}
          size="sm"
          aria-label={`Includes: ${value === null ? "any" : words(value)}`}
          data-testid="gen-include"
          className={SETTING_FIELD}
        >
          <span className={cn("truncate", value === null && "text-muted")}>
            {value === null ? "Any" : words(value)}
          </span>
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem value={ANY}>
            Any <Count n={total} />
          </SelectItem>
          {choices.map(([key, n]) => (
            <SelectItem key={key} value={key}>
              <span className={cn(key !== NO_CHOICE && "ident")}>
                {words(key)}
              </span>{" "}
              <Count n={n} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

function Count({ n }: { n: number }) {
  return <span className="tnum text-muted">{n}</span>;
}

/** The results' rows, in their own shape, while the first ones are found. */
export function ResultsSkeleton() {
  return (
    <div role="status" aria-label="Generating schedules" className="mt-2">
      {[0.6, 0.7, 0.56, 0.64, 0.6].map((w, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: never reorders
          key={i}
          className={cn("mx-2 flex items-center gap-3 px-2 py-2", ROW_GAP)}
        >
          <Skeleton className={THUMB} />
          <div className="flex-1">
            <div className="flex h-5 items-center">
              <Skeleton className="h-3" style={{ width: `${w * 100}%` }} />
            </div>
            <Skeleton className="mt-1 h-2.5 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A schedule's week, small. */
const THUMB = "h-13 w-[60px]";

/** One of a result's facts in words: "with CMSC420", "2 hr of gaps". */
function factWords({ kind, mark, courses }: Fact): string {
  if (kind === "mark") return mark;
  return courses.length > 0 ? `with ${courses.join(" + ")}` : NO_OPTIONAL;
}

type Fact = {
  kind: ResultFact;
  mark: string;
  courses: readonly CourseCode[];
};

/** `factWords`, its course codes in the code face, each kept whole. */
function FactWords(fact: Fact) {
  const { kind, courses } = fact;
  if (kind === "mark" || courses.length === 0) return <>{factWords(fact)}</>;
  return (
    <>
      with{" "}
      {courses.map((code, i) => (
        <Fragment key={code}>
          <span className="whitespace-nowrap">
            <span className="ident">{code}</span>
            {i < courses.length - 1 ? " +" : null}
          </span>{" "}
        </Fragment>
      ))}
    </>
  );
}

/**
 * Memoized: the panel reads the view, so opening a result or coming Back to
 * the list draws it again, and its 50 rows with it, though none changed.
 * Every prop is the list's own memo (or a ref), so a row draws when it does.
 */
const ResultRow = memo(function ResultRow({
  row,
  full,
  problems,
  classes,
  says,
  courses,
  request,
  index,
  colors,
  plan,
  arrowing,
}: {
  row: Row;
  /** Its full sections, and its problems with them (`problemCounts`): numbers, so the memo holds. */
  full: number;
  problems: number;
  /** When the classes meet that tell it from the rows with its title. */
  classes: readonly ClassTime[];
  /** Its own facts after those (`tellApart`). */
  says: readonly ResultFact[];
  /** The courses it took that `classes` doesn't name. */
  courses: readonly CourseCode[];
  request: GenerateRequest;
  index: CatalogIndex;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  plan: Plan | null;
  /** True while the list moves focus with the arrow keys. */
  arrowing: RefObject<boolean>;
}) {
  const { result, rank, facts } = row;
  const label = optionLabel(rank);
  const warnings = optionWarnings({ full, problems });
  const preview = usePreview(plan, result, request, label);
  const told = says.map((kind) => ({ kind, mark: facts.mark, courses }));
  // "CMSC351 Tu 12:30pm, STAT400 F 9am ET": once on its line.
  const eastern = useEasternLabel();
  const lastTimed = classes.findLast((t) => t.start !== null);
  const whenOf = (t: ClassTime) => classWhen(t, eastern && t === lastTimed);
  const under = [
    ...warnings,
    ...classes.map((t) => `${t.courseCode} ${whenOf(t)}`),
    ...told.map(factWords),
  ];

  return (
    <ListRow
      as="li"
      data-testid="generated-plan"
      className="cursor-pointer"
      // A mouse moved over it previews it: not one at rest where the list
      // landed or scrolled, and not a finger, whose tap opens the result,
      // which previews it anyway.
      onPointerMove={(e) => {
        if (pointerMoved(e.nativeEvent)) preview.show();
      }}
      onPointerLeave={preview.hide}
      lead={
        <div className={THUMB}>
          <MiniWeek sections={result.sections} index={index} colors={colors} />
        </div>
      }
      secondary={
        under.length > 0 ? (
          <span className="tnum block overflow-hidden">
            <PhraseLine
              phrases={[
                ...warnings.map((warning) => (
                  <span key={warning} className="text-warn">
                    {warning}
                  </span>
                )),
                ...classes.map((t) => (
                  <span key={t.courseCode} data-result-class="">
                    <span className="ident">{t.courseCode}</span> {whenOf(t)}
                  </span>
                )),
                ...told.map((fact) =>
                  fact.kind === "mark" ? (
                    <span key="mark" data-testid="rank-marks">
                      <FactWords {...fact} />
                    </span>
                  ) : (
                    <WrappingPhrase key="courses">
                      <FactWords {...fact} />
                    </WrappingPhrase>
                  ),
                ),
              ]}
            />
          </span>
        ) : undefined
      }
      trail={<span className="text-muted">{rank}</span>}
    >
      {/* The row is one press and one tab stop: its button covers it, and
          its name says the row's facts in the row's order. */}
      <button
        type="button"
        data-result-open=""
        aria-label={`${label}: ${[facts.shape, ...under].join(" · ")}`}
        onClick={() =>
          openDrill({ kind: "generated-plan", resultId: result.id })
        }
        onFocus={() => {
          if (arrowing.current) preview.show();
        }}
        onKeyUp={(e) => {
          // Tabbed to: the key comes up on the row it reached.
          if (e.key === "Tab") preview.show();
        }}
        onBlur={preview.hide}
        className={cn(
          "tnum block w-full overflow-hidden text-left font-medium text-sm",
          ROW_COVER,
        )}
      >
        <PhraseLine phrases={facts.shape.split(" · ")} />
      </button>
    </ListRow>
  );
});

/**
 * A result on the calendar while the mouse is over it or the keyboard is
 * on it, as Search previews a course's sections: the same preview
 * its details show, gone when the pointer or focus leaves. It only clears
 * its own, so the details opened by a click keep theirs. Not on a plain
 * focus: Esc from the details hands focus back to the row, and the preview
 * should go away with them.
 */
function usePreview(
  plan: Plan | null,
  result: GeneratedPlan,
  request: GenerateRequest,
  label: string,
) {
  const shown = useRef<PlanPreview | null>(null);
  const hide = () => {
    if (shown.current && useUi.getState().previewPlan === shown.current)
      useUi.getState().setPreviewPlan(null);
    shown.current = null;
  };
  const show = () => {
    if (!plan) return;
    if (shown.current && useUi.getState().previewPlan === shown.current) return;
    const next: PlanPreview = {
      plan: { ...plan, courses: coursesOf(result, request), name: label },
      label,
    };
    shown.current = next;
    useUi.getState().setPreviewPlan(next);
  };
  // A row that goes away while previewed (Edit, a filter) takes it along.
  // biome-ignore lint/correctness/useExhaustiveDependencies: unmount only
  useEffect(() => hide, []);
  return { show, hide };
}
