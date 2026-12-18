import { cn } from "cn";
import {
  Fragment,
  type KeyboardEvent,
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
  chosenCourses,
  differencesFrom,
  freeWeekdays,
  hasChoices,
  movedFrom,
  type ResultFact,
  type ResultFacts,
  tellApart,
} from "~/core/generate/describe";
import { preferenceMark, preferenceOf } from "~/core/generate/preferences";
import { changesFrom } from "~/core/generate/result-plan";
import type {
  CourseCode,
  CourseColor,
  GeneratedPlan,
  GenerateRequest,
  GenerateResult,
  Plan,
  RankFactor,
} from "~/core/schema";
import { openDrill } from "~/features/schedule/schedule-nav";
import { type PlanPreview, useUi } from "~/state/ui-store";
import { Button } from "~/ui/button";
import { ListRow, RowList } from "~/ui/list-row";
import { PhraseLine } from "~/ui/phrase-line";
import { RADIUS } from "~/ui/radius";
import { Select, SelectContent, SelectItem, SelectTrigger } from "~/ui/select";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { SETTING_FIELD, SettingRow } from "./filter-fields";
import { PREFERENCE_LABELS } from "./filter-words";
import {
  differenceLabel,
  freeDaysLabel,
  type LeadDifference,
  leadDifferences,
  leadWords,
  optionLabel,
  spanLabel,
  unfitWildcardNote,
  wildcardNote,
} from "./labels";
import { MiniWeek } from "./mini-week";
import { coursesOf } from "./save";

// The ranked list (SPEC §3.9; PRODUCT-MODEL /schedule/generate): a row per
// schedule, led by what tells it from the row above (its courses, its days
// and hours, or a section's time: `tellApart`), its other facts under that,
// and what every schedule shares said once, over the list. Pointing at a
// row, or arrowing to it, previews it on the calendar. The row opens its
// details, where it's added.

const PAGE = 50;
const NONE = "none";
const ANY = "any";
/** A result that took none of the courses left open. */
const NO_OPTIONAL = "No optional courses";

type Row = {
  result: GeneratedPlan;
  rank: number;
  facts: ResultFacts;
  /** How far it is from the open schedule, said whole, for its label. */
  apart: string;
  /** The filter this row falls under: its chosen courses, or NONE. */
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
  const [filter, setFilter] = useState<string | null>(null);
  const { results } = result;
  const top = results[0];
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
        const apart = apartWords(r, i + 1, request, index, plan, top);
        return {
          result: r,
          rank: i + 1,
          facts: {
            courses:
              included.length > 0
                ? included.join(" + ")
                : hasChoices(request.items) || result.wildcards.length > 0
                  ? NO_OPTIONAL
                  : "",
            shape: [
              freeDaysLabel(freeWeekdays(r, index), r.stats),
              spanLabel(r.stats),
            ].join(" · "),
            mark: preferenceMark(ranked, r.breakdown, r.stats).words,
            apart: apart.words,
          },
          apart: apart.full ?? apart.words,
          choiceKey: chosen.length ? chosen.join(" + ") : NONE,
        };
      }),
    [results, result.wildcards, request, index, plan, top, ranked],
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
  const told = useMemo(() => {
    const { shared, rows: says } = tellApart(visible.map((r) => r.facts));
    const used = new Set<string>();
    return {
      shared,
      rows: says.map(({ lead, like, rest }, i) => {
        const result = visible[i]?.result;
        const other = visible[like ?? -1]?.result;
        const sections =
          lead === "sections" && result && other
            ? leadDifferences(movedFrom(result, other, index), used)
            : [];
        // Nothing moved that has a time: its days and hours lead, once.
        return lead === "sections" && sections.length === 0
          ? { lead: "shape" as const, rest: [], sections }
          : { lead, rest, sections };
      }),
    };
  }, [visible, index]);
  const [best] = visible;
  const more = visible.length - shown;
  // Arrowing moves between rows and previews each one; a plain focus (Esc
  // back from the details) doesn't, so the preview leaves with them.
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
            onChange={setFilter}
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
              <Fragment key={kind}>
                {i === 0 ? "All: " : null}
                <FactWords kind={kind} facts={best.facts} />
                {kind === "apart" && plan && /differs?$/.test(best.facts.apart)
                  ? ` from ${plan.name}`
                  : null}
              </Fragment>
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
            lead={told.rows[i]?.lead ?? "shape"}
            rest={told.rows[i]?.rest ?? []}
            sections={told.rows[i]?.sections ?? []}
            request={request}
            index={index}
            colors={colors}
            plan={plan}
            ranked={ranked}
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
  const words = (key: string) => (key === NONE ? "None" : key);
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
              <span className={cn(key !== NONE && "ident")}>{words(key)}</span>{" "}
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
        // biome-ignore lint/suspicious/noArrayIndexKey: never reorders
        <div key={i} className="mx-2 mb-1 flex gap-3 px-2 py-2">
          <Skeleton className={THUMB} />
          <div className="flex-1">
            <div className="flex h-5 items-center">
              <Skeleton className="h-3" style={{ width: `${w * 100}%` }} />
            </div>
            <Skeleton className="mt-1 h-2.5 w-2/5" />
            <Skeleton className="mt-1.5 h-2.5 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A schedule's week, small. */
const THUMB = "h-13 w-[60px]";

/** One of a result's facts, its course codes in the code face. */
function FactWords({ kind, facts }: { kind: ResultFact; facts: ResultFacts }) {
  if (kind === "courses" && facts.courses !== NO_OPTIONAL)
    return (
      <>
        with <span className="ident">{facts.courses}</span>
      </>
    );
  return <>{facts[kind]}</>;
}

/** Where a fact's words are looked for, by tests. */
const FACT_TEST_ID: Partial<Record<ResultFact, string>> = {
  mark: "rank-marks",
  apart: "result-apart",
};

function ResultRow({
  row,
  lead,
  rest,
  sections,
  request,
  index,
  colors,
  plan,
  ranked,
  arrowing,
}: {
  row: Row;
  /** What it leads with, and the facts under that (`tellApart`). */
  lead: ResultFact | "sections";
  rest: readonly ResultFact[];
  /** What it leads with when every fact is an earlier result's too. */
  sections: readonly LeadDifference[];
  request: GenerateRequest;
  index: CatalogIndex;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  plan: Plan | null;
  /** What the list is ranked by. */
  ranked: RankFactor;
  /** True while the list moves focus with the arrow keys. */
  arrowing: RefObject<boolean>;
}) {
  const { result, rank, facts } = row;
  const label = optionLabel(rank);
  const preview = usePreview(plan, result, request, label);
  const said = lead !== "sections" ? facts[lead] : leadWords(sections);

  return (
    <ListRow
      as="li"
      data-testid="generated-plan"
      className="cursor-pointer"
      align="start"
      // A mouse previews. A finger's tap opens the result, which previews
      // it anyway.
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") preview.show();
      }}
      onPointerLeave={preview.hide}
      lead={
        <div className={THUMB}>
          <MiniWeek sections={result.sections} index={index} colors={colors} />
        </div>
      }
      secondary={
        rest.length > 0 ? (
          <span className="tnum block overflow-hidden">
            <PhraseLine
              phrases={rest.flatMap((kind): ReactNode[] =>
                kind === "shape"
                  ? facts.shape.split(" · ")
                  : [
                      <span key={kind} data-testid={FACT_TEST_ID[kind]}>
                        <FactWords kind={kind} facts={facts} />
                      </span>,
                    ],
              )}
            />
          </span>
        ) : undefined
      }
      trail={<span className="text-muted">{rank}</span>}
    >
      {/* The row is one press and one tab stop: its button covers it. */}
      <button
        type="button"
        data-result-open=""
        aria-label={`${label}: ${said}. ${[facts.shape, facts.courses, `${PREFERENCE_LABELS[ranked]}: ${facts.mark}`, row.apart].filter((words) => words && words !== said).join(" · ")}`}
        onClick={() =>
          openDrill({ kind: "generated-plan", resultId: result.id })
        }
        onFocus={() => {
          if (arrowing.current) preview.show();
        }}
        onBlur={preview.hide}
        className={cn(
          "tnum block w-full overflow-hidden text-left font-medium text-sm outline-hidden after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/30",
          RADIUS.rowAfter,
        )}
      >
        <PhraseLine
          phrases={
            lead === "sections"
              ? sections.map((d) => (
                  <Fragment key={d.courseCode}>
                    <span className="ident">{d.courseCode}</span> {d.when}
                  </Fragment>
                ))
              : lead === "courses"
                ? [
                    <span
                      key="courses"
                      className={cn(facts.courses !== NO_OPTIONAL && "ident")}
                    >
                      {facts.courses}
                    </span>,
                  ]
                : said.split(" · ")
          }
        />
      </button>
    </ListRow>
  );
}

/**
 * How far a schedule is from the open one, as its details compare it, and
 * with none open, from Option 1: "2 sections differ", said whole in `full`.
 * Where most of them differ it says nothing on the row, as the calendar then
 * outlines none: down a list, "5 sections differ" tells no row from another.
 */
function apartWords(
  result: GeneratedPlan,
  rank: number,
  request: GenerateRequest,
  index: CatalogIndex,
  plan: Plan | null,
  top: GeneratedPlan | undefined,
): { words: string; full?: string } {
  const differ = (n: number) =>
    n === 1 ? "1 section differs" : `${n} sections differ`;
  const shown = (n: number) =>
    n * 2 > result.sections.length ? "" : differ(n);
  if (!plan) {
    const diffs = top && rank > 1 ? differencesFrom(result, top, index) : [];
    if (diffs.length === 0)
      return { words: rank === 1 ? "Best match" : "Otherwise as Option 1" };
    return {
      words: shown(diffs.length),
      full: `${differ(diffs.length)} from Option 1: ${diffs.map(differenceLabel).join(", ")}`,
    };
  }
  const changes = changesFrom(plan, coursesOf(result, request));
  const named = changes.flatMap((c) =>
    c.kind === "added" || c.kind === "switched" || c.kind === "placed"
      ? [`${c.courseCode} ${c.to}`]
      : [],
  );
  if (named.length > 0)
    return {
      words: shown(named.length),
      full: `${differ(named.length)} from ${plan.name}: ${named.join(", ")}`,
    };
  const [first, ...rest] = changes;
  return {
    words: first
      ? `Without ${first.courseCode}${rest.length > 0 ? ` +${rest.length}` : ""}`
      : "Same sections",
  };
}

/**
 * A result on the calendar while the mouse is over it or the arrow
 * keys are on it, as Search previews a course's sections: the same preview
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
