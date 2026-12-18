import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ListRow } from "~/components/panel";
import { PhraseLine } from "~/components/phrase-line";
import type { CatalogIndex } from "~/core/catalog";
import {
  chosenCourses,
  differencesFrom,
  freeWeekdays,
  hasChoices,
  type SectionDifference,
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
  SectionKey,
} from "~/core/schema";
import { openDrill } from "~/features/schedule/schedule-nav";
import { type PlanPreview, useUi } from "~/state/ui-store";
import { Button } from "~/ui/button";
import { CHIP_ROWS, Chip } from "~/ui/chip";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { WithTooltip } from "~/ui/tooltip";
import { PREFERENCE_LABELS } from "./filter-words";
import {
  differenceLabel,
  differenceWhen,
  EQUIVALENTS_TIP,
  filledTip,
  freeDaysLabel,
  optionLabel,
  spanLabel,
  unfitWildcardNote,
  wildcardNote,
} from "./labels";
import { MiniWeek, type MiniWeekMark } from "./mini-week";
import { coursesOf } from "./save";
import { ScoreBar } from "./score-bar";

// The ranked list (SPEC §3.9; PRODUCT-MODEL /schedule/generate): a row per
// plan with a one-line summary (free days and hours), and under it one
// muted line that says why it ranks there (Prefer's mark), what it includes
// when the person left a choice open, and where it differs from Option 1.
// Pointing at a row, or arrowing to it, previews it on the calendar, so the
// canvas is live the whole time. The row opens its details, where it's
// added as a plan.

const PAGE = 50;
/** Sections named per row before "+2 more". */
const DIFFS_SHOWN = 1;
const NONE = "none";

type Row = {
  result: GeneratedPlan;
  rank: number;
  chosen: CourseCode[];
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
}: {
  request: GenerateRequest;
  result: GenerateResult;
  index: CatalogIndex;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  plan: Plan | null;
  termName: string;
  /** A chip changed: these are about to be replaced. */
  refreshing?: boolean;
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
        return {
          result: r,
          rank: i + 1,
          chosen,
          choiceKey: chosen.length ? chosen.join(" + ") : NONE,
        };
      }),
    [results, request.items],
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
  const visible =
    filter === null ? rows : rows.filter((r) => r.choiceKey === filter);
  const more = visible.length - shown;
  // Arrowing moves between rows and previews each one; a plain focus (Esc
  // back from the details) doesn't, so the preview leaves with them.
  const arrowing = useRef(false);
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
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
      {choices.length > 0 ? (
        <div
          role="toolbar"
          aria-label="Filter by included courses"
          className={cn(
            "flex flex-wrap items-center gap-x-1 px-4 pt-2 pb-2",
            CHIP_ROWS,
          )}
        >
          <span className="mr-0.5 text-xs text-faint">Includes</span>
          <FilterChip
            label="All"
            count={rows.length}
            active={filter === null}
            tip="Show every schedule"
            onClick={() => setFilter(null)}
          />
          {choices.map(([key, count]) => (
            <FilterChip
              key={key}
              label={key === NONE ? "None" : key}
              mono={key !== NONE}
              count={count}
              active={filter === key}
              tip={
                key === NONE
                  ? "Only schedules without the optional courses"
                  : `Only schedules with ${key}`
              }
              onClick={() => setFilter(filter === key ? null : key)}
            />
          ))}
        </div>
      ) : null}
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
      <ComparedWith plan={plan} />
      {/* Hover glides from result to result (~/ui/glide). */}
      <div className={GLIDE_GROUP}>
        <GlideFill />
        <ul
          aria-label="Generated schedules"
          aria-busy={refreshing}
          onKeyDown={onKeyDown}
          className={cn(
            "transition-opacity",
            // The last results stay put, dimmed, while a re-run finishes:
            // the list never blinks empty.
            refreshing && "opacity-60",
          )}
        >
          {visible.slice(0, shown).map((row, i, all) => (
            <ResultRow
              key={row.result.id}
              row={row}
              top={top}
              prev={all[i - 1]?.result}
              showChoices={
                hasChoices(request.items) || result.wildcards.length > 0
              }
              request={request}
              index={index}
              colors={colors}
              plan={plan}
              ranked={ranked}
              arrowing={arrowing}
            />
          ))}
        </ul>
      </div>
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
  if (result.results.length === 0)
    return <>None fit these courses and filters</>;
  if (!result.capped && !result.truncated)
    return <>Every combination that fits</>;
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
 * What each row's sections are compared with, said once over the list, as
 * the details say it over theirs ("Compared with Schedule A"): the open
 * schedule, or with none, Option 1. Once, not on every row: beside "75
 * ways" the name pushed the row's line past its 205px at 1280 (review
 * round 20, where the rows named Option 1's differences unsaid).
 */
function ComparedWith({ plan }: { plan: Plan | null }) {
  return (
    <p
      data-testid="results-compared-with"
      className="px-4 pt-1 pb-2 text-muted text-xs"
    >
      {plan
        ? `Sections that differ from ${plan.name}`
        : "Sections that differ from Option 1"}
    </p>
  );
}

/** Differences the row above doesn't share first, so neighbors read apart. */
function byNeighbor(
  diffs: SectionDifference[],
  prev: GeneratedPlan | undefined,
): SectionDifference[] {
  if (!prev) return diffs;
  const shared = (d: SectionDifference) =>
    prev.sections.includes(`${d.courseCode}-${d.sectionCode}`) ? 1 : 0;
  return [...diffs].sort((a, b) => shared(a) - shared(b));
}

function FilterChip({
  label,
  count,
  active,
  mono,
  tip,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  mono?: boolean;
  tip: string;
  onClick: () => void;
}) {
  return (
    <WithTooltip label={tip}>
      <Chip on={active} aria-pressed={active} onClick={onClick}>
        <span className={cn(mono && "ident")}>{label}</span>
        <span className={cn("tnum", active ? "text-muted" : "text-faint")}>
          {count}
        </span>
      </Chip>
    </WithTooltip>
  );
}

function ResultRow({
  row,
  top,
  prev,
  showChoices,
  request,
  index,
  colors,
  plan,
  ranked,
  arrowing,
}: {
  row: Row;
  top: GeneratedPlan | undefined;
  /** The row above, whose differences come last: they don't tell the two apart. */
  prev: GeneratedPlan | undefined;
  showChoices: boolean;
  request: GenerateRequest;
  index: CatalogIndex;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  plan: Plan | null;
  /** What the list is ranked by. */
  ranked: RankFactor;
  /** True while the list moves focus with the arrow keys. */
  arrowing: RefObject<boolean>;
}) {
  const { result, rank, chosen } = row;
  // What the person left open: the pick-N and optional courses it takes,
  // then the course each wildcard took.
  const included = [...chosen, ...result.filled.map((f) => f.courseCode)];
  const label = optionLabel(rank);
  const changes = useMemo(
    () => (plan ? changesFrom(plan, coursesOf(result, request)) : []),
    [plan, result, request],
  );
  const marks = useMemo(() => {
    const m = new Map<SectionKey, MiniWeekMark>();
    for (const c of changes)
      if (c.kind === "added" || c.kind === "switched" || c.kind === "placed")
        m.set(`${c.courseCode}-${c.to}`, "changed");
    return m;
  }, [changes]);
  const free = freeWeekdays(result, index);
  const diffs =
    top && rank > 1
      ? byNeighbor(differencesFrom(result, top, index), prev)
      : [];
  const summary = `${freeDaysLabel(free, result.stats)} · ${spanLabel(result.stats)}`;
  const why = preferenceMark(ranked, result.breakdown, result.stats);
  const preview = usePreview(plan, result, request, label);
  const includes = showChoices
    ? included.length
      ? `with ${included.join(" + ")}`
      : "No optional courses"
    : null;
  // What sets it apart, against what the list says it's compared with
  // (`ComparedWith`): the open schedule, as its details compare it
  // ("Compared with Schedule A", each section "Was 0702"), so the row and
  // its details name the same sections (review round 20: the row said
  // "CMSC330 0307", Option 1's difference, under details that listed
  // ENGL101 1601 and STAT400 0423). With no open schedule, against Option 1.
  const fromPlan = plan
    ? changes.flatMap((c) =>
        c.kind === "added" || c.kind === "switched" || c.kind === "placed"
          ? [{ courseCode: c.courseCode, sectionCode: c.to }]
          : [],
      )
    : null;
  const listed = <T,>(named: readonly T[], words: (d: T) => string) =>
    `${named.slice(0, DIFFS_SHOWN).map(words).join(", ")}${named.length > DIFFS_SHOWN ? ` +${named.length - DIFFS_SHOWN}` : ""}`;
  const apartIn = (words: (d: (typeof diffs)[number]) => string) =>
    plan && fromPlan
      ? fromPlan.length > 0
        ? listed(fromPlan, (d) => `${d.courseCode} ${d.sectionCode}`)
        : changes.length > 0
          ? `Without ${listed(changes, (c) => c.courseCode)}`
          : "Same sections"
      : rank === 1
        ? "Best match"
        : diffs.length > 0
          ? listed(diffs, words)
          : "Otherwise as Option 1";
  // The name says when; the row shows the sections alone, which fit beside
  // the preference's words ("CMSC131 0105 MTuWThF 1pm" cut to "C…").
  const apart = apartIn(
    (d) => `${d.courseCode} ${d.sectionCode} ${differenceWhen(d)}`,
  );
  const apartShort = apartIn((d) => `${d.courseCode} ${d.sectionCode}`);
  // The whole line, for the button's name: on screen it truncates.
  const line = [
    why.words,
    includes,
    plan
      ? `vs ${plan.name}: ${apart}`
      : rank > 1
        ? `vs Option 1: ${apart}`
        : apart,
    result.equivalents.count > 1 ? `${result.equivalents.count} ways` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const ways =
    result.equivalents.count > 1 ? (
      // Under its words or beside them, on the row's last line: above, it
      // lay over the row's own title (review round 19).
      <WithTooltip label={EQUIVALENTS_TIP} side="bottom">
        {/* Words, not "×2": a bare multiplier said nothing until hovered. */}
        <span className="whitespace-nowrap text-faint">
          {result.equivalents.count} ways
        </span>
      </WithTooltip>
    ) : null;

  // The row being read, under the pointer or with focus in it: its lines
  // are labels (`data-label`, docs/RULES.md §7), so neither of its tooltips
  // lies over its words. Each takes a side clear of them, over the
  // neighbouring row where it must ("75 ways" lay over the row's own title,
  // and the chevron's covered the row it opens; review round 19).
  const [reading, setReading] = useState(false);
  const words = reading ? "" : undefined;

  return (
    <ListRow
      as="li"
      data-testid="generated-plan"
      // A click anywhere on the row opens the details, as its one button
      // does, the keyboard's one tab stop. Not by stretching the button over
      // the row (its `after:`): its tooltip then sat beside the whole row,
      // 23px off the chevron, and opened wherever the pointer crossed a row
      // (review round 19).
      className="cursor-pointer hover:bg-hover"
      onClick={(e) => {
        if (e.target instanceof Element && e.target.closest("button")) return;
        openDrill({ kind: "generated-plan", resultId: result.id });
      }}
      // Like Search (#48): a mouse previews. A finger's tap opens the
      // result, which previews it anyway.
      onPointerEnter={(e) => {
        setReading(true);
        if (e.pointerType === "mouse") preview.show();
      }}
      onPointerLeave={() => {
        setReading(false);
        preview.hide();
      }}
      onFocus={() => setReading(true)}
      onBlur={() => setReading(false)}
      // Three lines: the columns share a top, so the chevron sits by the
      // title and its tooltip above it clears the row (review round 19).
      align="start"
      lead={
        <div className="h-11 w-[60px]">
          <MiniWeek
            sections={result.sections}
            index={index}
            colors={colors}
            marks={marks}
          />
        </div>
      }
      secondary={
        // Whole phrases, wrapping between them (RULES §12): at the 359px sidebar
        // "1 hr 20 min gaps · Be…" and "· CM…" were cut (review round 18).
        <div
          className="overflow-hidden text-muted"
          title={
            [
              includes,
              result.filled.length > 0 ? filledTip(result.filled) : null,
              plan && fromPlan
                ? fromPlan.length > 0
                  ? `vs ${plan.name}: ${fromPlan.map((d) => `${d.courseCode} ${d.sectionCode}`).join(", ")}`
                  : apart
                : diffs.length > 0
                  ? diffs.map(differenceLabel).join(", ")
                  : apart,
            ]
              .filter(Boolean)
              .join("\n") || undefined
          }
        >
          {/* The same parts on the same lines in every row, at every
              width: what it's ranked by (and what it takes), then what
              sets it apart ("Best match" on the first) with its ways.
              Wrapped as one line, "Best match" sat beside the gaps on row
              1 and "75 ways" alone under it (review round 19). */}
          <div data-label={words}>
            <PhraseLine
              phrases={[
                <span
                  key="why"
                  data-testid="rank-marks"
                  title={PREFERENCE_LABELS[ranked]}
                  className="inline-flex items-center gap-1 align-middle"
                >
                  <ScoreBar score={why.score} />
                  <span>{why.words}</span>
                </span>,
                ...(includes
                  ? [
                      included.length ? (
                        <span key="with">
                          with{" "}
                          <span className="ident text-fg">
                            {included.join(" + ")}
                          </span>
                        </span>
                      ) : (
                        includes
                      ),
                    ]
                  : []),
              ]}
            />
          </div>
          <div data-label={words}>
            <PhraseLine
              phrases={[
                <span key="apart" data-testid="result-apart">
                  {apartShort}
                </span>,
                ...(ways ? [ways] : []),
              ]}
            />
          </div>
        </div>
      }
      trail={
        // Rank, then the drill-in chevron every list uses.
        <div className="flex items-center gap-0.5">
          <span className="text-faint">{rank}</span>
          {/* Above the chevron, 6px off, clear of its own row's words,
              and short: over the row above, "See every course and
              section, then add it as Schedule C" lay over all of its last
              line (review round 19). The details say "Add as Schedule C".
              Beside, it would cover the preview. */}
          <WithTooltip label="See its sections" side="top">
            <Button
              variant="ghost"
              size="icon-sm"
              data-result-open=""
              aria-label={`${label}: ${summary}. ${PREFERENCE_LABELS[ranked]}: ${line}`}
              onClick={() =>
                openDrill({ kind: "generated-plan", resultId: result.id })
              }
              onFocus={() => {
                if (arrowing.current) preview.show();
              }}
              onBlur={preview.hide}
              className="text-faint"
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </WithTooltip>
        </div>
      }
    >
      {/* "5 days · 12:30pm–4:45pm" whole, its phrases wrapping between
          them at 320px, never "12:30pm–4:45…" (review round 18). */}
      <div
        data-label={words}
        className="tnum overflow-hidden font-medium text-sm"
      >
        <PhraseLine
          phrases={[freeDaysLabel(free, result.stats), spanLabel(result.stats)]}
        />
      </div>
    </ListRow>
  );
}

/**
 * A result on the calendar while the mouse is over it (QA S2) or the arrow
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
