import { cn } from "cn";
import {
  Asterisk,
  CalendarDays,
  ListChecks,
  Minus,
  Plus,
  X,
} from "lucide-react";
import { type ReactNode, type Ref, useEffect, useMemo } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import {
  type CatalogIndex,
  noMatchesMessage,
  sameWildcard,
  wildcardCourses,
  wildcardId,
  wildcardLabel,
  wildcardNoun,
} from "~/core/catalog";
import { COURSE_PALETTE, courseColors } from "~/core/color";
import {
  addWildcard,
  draftCourseCodes,
  planCourseItems,
  removeWildcard,
} from "~/core/generate/draft";
import type {
  CourseCode,
  CourseColor,
  GenerateDraftItem,
  GenWildcardItem,
  Plan,
  Wildcard,
} from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { openCourse } from "~/features/courses/actions";
import { useKeptFocus } from "~/hooks/use-kept-focus";
import { newLocalId } from "~/state/ids";
import { useUi } from "~/state/ui-store";
import { ActionMenu, ActionMenuItem } from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { ListRow, ROW_COVER, ROW_REVEAL, RowList } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { Select, SelectContent, SelectItem, SelectTrigger } from "~/ui/select";
import { WithTooltip } from "~/ui/tooltip";
import { CourseField } from "./course-field";
import type { DraftUpdate } from "./use-draft";

// Courses to fit (SPEC §3.9; PRODUCT-MODEL /schedule/generate): a list of rows,
// each Required or Optional, plus "pick N of these" groups. Pointing at a
// course's row, or tabbing to it, draws its sections on the calendar as ghosts,
// as Search does; pressing it opens the course, as a course's row does anywhere.

type PickItem = Extract<GenerateDraftItem, { kind: "pick" }>;

/** A course row's two lines: its code, then its title or why it can't run. */
type Facts = { title: string | null; missing: boolean; color: CourseColor };

export function CourseList({
  items,
  update,
  index,
  complete,
  termName,
  colors,
  needsCourse = false,
  from = null,
  inputRef,
}: {
  items: readonly GenerateDraftItem[];
  update: DraftUpdate;
  index: CatalogIndex | undefined;
  /** The whole term has loaded, so a missing course really isn't offered. */
  complete: boolean;
  termName: string;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  /** Generate plans was pressed with nothing to fit: say what's missing. */
  needsCourse?: boolean;
  /** Where the courses listed came from, while they're the ones it brought: "Schedule A and your four-year plan". */
  from?: string | null;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const listed = useMemo(() => new Set(draftCourseCodes(items)), [items]);
  // The ghosts go with the form (to the results, another tab).
  useEffect(() => () => useUi.getState().setHoverCourse(null), []);
  // And with their course: a row removed under the pointer, or from its own
  // button, never says the pointer or the focus left it.
  useEffect(() => {
    const { hoverCourse, setHoverCourse } = useUi.getState();
    if (hoverCourse && !listed.has(hoverCourse)) setHoverCourse(null);
  }, [listed]);
  // Nor does removing one drop the keyboard to the top of the page, while the
  // list has another.
  useKeptFocus({ row: "data-generate-row", target: "button:not([disabled])" });
  const setItems = (
    change: (items: GenerateDraftItem[]) => GenerateDraftItem[],
  ) => update((d) => ({ ...d, items: change([...d.items]) }));

  // Courses without a stored color still come out distinct in the list.
  const resolved = courseColors(
    [...listed].map((courseCode) => ({ courseCode, meetings: [] })),
    colors,
  );
  const facts = (code: CourseCode): Facts => ({
    color: resolved[code] ?? COURSE_PALETTE[0],
    title: index?.courses.get(code)?.title ?? null,
    missing: complete && index !== undefined && !index.courses.has(code),
  });
  const rows = items.filter((i) => i.kind !== "pick");

  return (
    <div className="flex flex-col gap-2 px-4">
      <CourseField
        index={index}
        exclude={listed}
        label="Add a course"
        // What it takes besides a course, said in the field itself.
        placeholder="Add a course, CMSC4XX or DSHS"
        inputRef={inputRef}
        onAdd={(courseCode) =>
          setItems((xs) => [
            ...xs,
            { kind: "course", courseCode, required: true },
          ])
        }
        wildcards={{
          onAdd: (wildcard) => setItems((xs) => addWildcard(xs, wildcard)),
          complete,
          termName,
        }}
      />
      {/* Always in the page, so a screen reader hears the words arrive. */}
      <p role="status" className="text-fg text-xs empty:hidden">
        {needsCourse && items.length === 0 ? "Add a course first" : ""}
      </p>
      {items.length === 0 ? (
        <p className="text-muted text-xs">
          A code like CMSC351, a level like CMSC4XX, a gen-ed like DSHS, or
          words from a title.
        </p>
      ) : null}
      {rows.length > 0 ? (
        <RowList as="ul" divided aria-label="Courses" className="-mx-4">
          {rows.map((item) =>
            item.kind === "wildcard" ? (
              <WildcardRow
                key={wildcardId(item.wildcard)}
                item={item}
                matches={
                  complete && index
                    ? wildcardCourses(index.courses.values(), item.wildcard, {
                        exclude: listed,
                      }).length
                    : null
                }
                termName={termName}
                onToggle={() =>
                  setItems((xs) =>
                    xs.map((x) =>
                      x.kind === "wildcard" &&
                      sameWildcard(x.wildcard, item.wildcard)
                        ? { ...x, required: !x.required }
                        : x,
                    ),
                  )
                }
                onRemove={() =>
                  setItems((xs) => removeWildcard(xs, item.wildcard))
                }
              />
            ) : item.kind === "course" ? (
              <CourseRow
                key={item.courseCode}
                courseCode={item.courseCode}
                required={item.required}
                termName={termName}
                {...facts(item.courseCode)}
                onToggle={() =>
                  setItems((xs) =>
                    xs.map((x) =>
                      x.kind === "course" && x.courseCode === item.courseCode
                        ? { ...x, required: !x.required }
                        : x,
                    ),
                  )
                }
                onRemove={() =>
                  setItems((xs) =>
                    xs.filter(
                      (x) =>
                        !(
                          x.kind === "course" &&
                          x.courseCode === item.courseCode
                        ),
                    ),
                  )
                }
              />
            ) : null,
          )}
        </RowList>
      ) : null}
      {items.map((item) =>
        item.kind === "pick" ? (
          <PickGroup
            key={item.id}
            group={item}
            index={index}
            exclude={listed}
            termName={termName}
            facts={facts}
            onChange={(next) =>
              setItems((xs) =>
                next
                  ? xs.map((x) =>
                      x.kind === "pick" && x.id === item.id ? next : x,
                    )
                  : xs.filter((x) => !(x.kind === "pick" && x.id === item.id)),
              )
            }
          />
        ) : null,
      )}
      {from || rows.length > 0 ? (
        // At the list's end, and only a course added or removed, which moves
        // the rows anyway, changes it: what Optional means is said whether
        // or not a course is, so picking it doesn't move Filters.
        <p className="text-muted text-xs">
          {from ? <span>From {from}.</span> : null}
          {from && rows.length > 0 ? " " : null}
          {rows.length > 0 ? (
            <span>Optional courses join when they fit.</span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** "CMSC351, MATH240 and 2 more": what an Add from item will bring in. */
function listWords(names: readonly string[]): string {
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/**
 * Every other way to fill the list, in one menu beside its label: the open
 * plan's courses, the four-year plan's semester (which also generates), and
 * a pick-one group.
 */
export function AddFrom({
  items,
  update,
  plan,
  fourYear,
  termName,
}: {
  items: readonly GenerateDraftItem[];
  update: DraftUpdate;
  plan: Plan | null;
  /**
   * The four-year plan's semester for this term, when it has anything: it
   * fills the list and generates.
   */
  fourYear: {
    readonly courses: readonly CourseCode[];
    readonly placeholders: readonly Wildcard[];
    readonly onGenerate: () => void;
  } | null;
  termName: string;
}) {
  const listed = new Set(draftCourseCodes(items));
  const fromPlan = (plan?.courses ?? []).filter(
    (c) => !listed.has(c.courseCode),
  );
  const add = (more: readonly GenerateDraftItem[]) =>
    update((d) => ({ ...d, items: [...d.items, ...more] }));
  return (
    <div className="-mr-2 flex" data-testid="add-from">
      <ActionMenu
        title="Add courses from"
        tooltip="Add courses from a schedule or your four-year plan, or a group to pick from"
        align="end"
        trigger={
          <Button
            variant="ghost"
            size="sm"
            className="whitespace-nowrap px-2 text-muted"
          >
            Add from…
          </Button>
        }
      >
        {plan && fromPlan.length > 0 ? (
          <ActionMenuItem
            icon={<CalendarDays />}
            hint={listWords(fromPlan.map((c) => c.courseCode))}
            tooltip="Placed courses come in required, bookmarked ones optional"
            onSelect={() => add(planCourseItems(fromPlan))}
          >
            {plan.name}'s courses
          </ActionMenuItem>
        ) : null}
        {fourYear ? (
          <ActionMenuItem
            icon={<IntegrationLabel product="plan" iconOnly />}
            hint={listWords([
              ...fourYear.courses,
              ...fourYear.placeholders.map(wildcardLabel),
            ])}
            tooltip={`Fills the list from your four-year plan's ${termName} and generates schedules`}
            onSelect={fourYear.onGenerate}
          >
            Four-year plan, {termName}
          </ActionMenuItem>
        ) : null}
        <ActionMenuItem
          icon={<ListChecks />}
          hint="For a requirement like any 1 of 3 humanities courses"
          onSelect={() =>
            add([{ kind: "pick", id: newLocalId(), count: 1, courses: [] }])
          }
        >
          Pick one of several
        </ActionMenuItem>
      </ActionMenu>
    </div>
  );
}

/**
 * Whether every schedule has the course: a choice of two, in a field as every
 * other setting of the form. One width for either word, so nothing in the
 * row moves.
 */
function RoleSelect({
  name,
  required,
  tip,
  onToggle,
}: {
  name: string;
  required: boolean;
  tip: string;
  onToggle: () => void;
}) {
  return (
    <Select
      value={required ? "required" : "optional"}
      onValueChange={(next) => {
        if ((next === "required") !== required) onToggle();
      }}
    >
      <WithTooltip label={tip}>
        <SelectTrigger
          size="sm"
          aria-label={`${name}: ${required ? "required" : "optional"}`}
          className="w-26"
        >
          <span>{required ? "Required" : "Optional"}</span>
        </SelectTrigger>
      </WithTooltip>
      <SelectContent align="end">
        <SelectItem value="required">Required</SelectItem>
        <SelectItem value="optional">Optional</SelectItem>
      </SelectContent>
    </Select>
  );
}

function RemoveButton({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) {
  return (
    <WithTooltip label={label}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        onClick={onRemove}
        className="text-muted"
      >
        <X />
      </Button>
    </WithTooltip>
  );
}

/**
 * A row of the list: a mark, the code with its state at the right, and its
 * title under both. Remove shows with the pointer or the keyboard. A row with
 * nothing to open doesn't light up under the pointer.
 */
function Row({
  mark,
  name,
  detail,
  struck = false,
  testId,
  ghost,
  onOpen,
  remove,
  children,
}: {
  mark: ReactNode;
  name: ReactNode;
  detail: ReactNode;
  struck?: boolean;
  testId: string;
  /** The course whose sections the calendar draws while this row is pointed at or focused. */
  ghost?: CourseCode;
  /** What pressing the row opens. */
  onOpen?: () => void;
  remove: ReactNode;
  children?: ReactNode;
}) {
  const show = (code: CourseCode | null) => {
    if (ghost !== undefined) useUi.getState().setHoverCourse(code);
  };
  const words = (
    <span
      data-row-name=""
      className={cn(
        "ident min-w-0 font-medium text-sm",
        struck && "text-muted line-through",
      )}
    >
      {name}
    </span>
  );
  // Two lines at most. A name cut there is whole in its tooltip, and always to
  // a screen reader, as the Courses list's is.
  const under = detail ? (
    <WithTooltip label={detail} wordless>
      <span
        data-row-detail=""
        className={cn("line-clamp-2 text-pretty", onOpen && "relative z-10")}
      >
        {detail}
      </span>
    </WithTooltip>
  ) : null;
  const actions = (
    <>
      <span className={cn("flex", ROW_REVEAL)}>{remove}</span>
      {children}
    </>
  );
  return (
    <ListRow
      as="li"
      align="start"
      data-testid={testId}
      data-generate-row={testId}
      still={!onOpen}
      // A finger's tap opens the course; only a mouse previews it.
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") show(ghost ?? null);
      }}
      onPointerLeave={() => show(null)}
      // Nor does the focus it leaves behind (back from the course).
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) show(ghost ?? null);
      }}
      onBlur={() => show(null)}
      lead={
        <span className="flex h-5 w-3 items-center justify-center">{mark}</span>
      }
      secondary={onOpen ? undefined : (under ?? undefined)}
    >
      {/* The controls share the code's line, so the title under them has the
          row's whole width and never wraps beside them. They reach up into
          the row's padding to sit centered on the code. */}
      {onOpen ? (
        <>
          <button
            type="button"
            onClick={onOpen}
            className={cn("block w-full text-left", ROW_COVER)}
          >
            {/* As tall as the controls make the line, which are beside the
                button and not in it. */}
            <span
              className={cn(
                "flex items-start",
                children
                  ? "min-h-6 max-md:min-h-7"
                  : "min-h-5.5 max-md:min-h-7.5",
              )}
            >
              {words}
            </span>
            {under ? (
              <span className="emph-secondary mt-0.5 block text-xs">
                {under}
              </span>
            ) : null}
          </button>
          <span
            data-row-actions=""
            className={cn(
              "absolute z-10 flex items-center",
              children ? "top-1 right-2 max-md:top-0" : "top-1 right-0",
            )}
          >
            {actions}
          </span>
        </>
      ) : (
        <span className="flex items-start justify-between gap-3">
          {words}
          <span
            data-row-actions=""
            className={cn(
              "flex shrink-0 items-center",
              children ? "-mt-1 max-md:-mt-2" : "-mt-1 -mr-2 -mb-0.5",
            )}
          >
            {actions}
          </span>
        </span>
      )}
    </ListRow>
  );
}

function CourseRow({
  courseCode,
  required,
  color,
  title,
  missing,
  termName,
  onToggle,
  onRemove,
}: Facts & {
  courseCode: CourseCode;
  /** null inside a pick group: neither required nor optional. */
  required: boolean | null;
  termName: string;
  onToggle?: () => void;
  onRemove: () => void;
}) {
  return (
    <Row
      testId={`gen-course-${courseCode}`}
      ghost={missing ? undefined : courseCode}
      onOpen={missing ? undefined : () => openCourse(courseCode)}
      mark={
        <span className={cn("size-2", RADIUS.dot)} style={dotStyle(color)} />
      }
      name={courseCode}
      detail={missing ? `Not offered in ${termName}` : title}
      struck={missing}
      remove={
        <RemoveButton label={`Remove ${courseCode}`} onRemove={onRemove} />
      }
    >
      {onToggle && required !== null ? (
        <RoleSelect
          name={courseCode}
          required={required}
          tip={required ? "Every schedule includes it" : "Added when it fits"}
          onToggle={onToggle}
        />
      ) : null}
    </Row>
  );
}

/** How a wildcard chip explains itself: what it asks for, from how many. */
function wildcardStatus(
  item: GenWildcardItem,
  matches: number | null,
  termName: string,
): { text: string; missing: boolean } {
  const noun = (n: number) => wildcardNoun(item.wildcard, n);
  if (matches === 0)
    return { text: noMatchesMessage(item.wildcard, termName), missing: true };
  if (matches !== null && matches < item.count)
    return {
      text: `There ${matches === 1 ? "is" : "are"} only ${matches} ${noun(matches)} in ${termName}, fewer than the ${item.count} you asked for.`,
      missing: false,
    };
  const many = item.count === 1 ? "one" : `${item.count}`;
  const which =
    matches === 1
      ? `the one ${noun(1)}`
      : matches === null
        ? `${many} ${noun(item.count)}`
        : `${many} of ${matches} ${noun(matches)}`;
  return {
    text: item.required
      ? `Every schedule includes ${which}`
      : `Adds ${which} when it fits`,
    missing: false,
  };
}

function WildcardRow({
  item,
  matches,
  termName,
  onToggle,
  onRemove,
}: {
  item: GenWildcardItem;
  /** Courses it can pick this term; null until the whole term has loaded. */
  matches: number | null;
  termName: string;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const label = wildcardLabel(item.wildcard);
  const status = wildcardStatus(item, matches, termName);
  const removeLabel =
    item.count > 1
      ? `Remove one ${wildcardNoun(item.wildcard, 1)}`
      : `Remove ${label}`;
  const many = item.count === 1 ? "1" : `${item.count}`;
  const detail = status.missing
    ? status.text
    : matches === null
      ? `Picks ${many} when the term has loaded`
      : `Picks ${many} of ${matches} ${wildcardNoun(item.wildcard, matches)}`;
  return (
    <Row
      testId={`gen-wildcard-${wildcardId(item.wildcard)}`}
      mark={<Asterisk className="size-3 text-muted" aria-hidden />}
      name={
        <span className="font-sans">
          {label}
          {item.count > 1 ? (
            <span className="tnum ml-1 font-normal text-muted">
              ×{item.count}
            </span>
          ) : null}
        </span>
      }
      detail={detail}
      struck={status.missing}
      remove={<RemoveButton label={removeLabel} onRemove={onRemove} />}
    >
      <RoleSelect
        name={`${label}${item.count > 1 ? ` ×${item.count}` : ""}`}
        required={item.required}
        tip={status.text}
        onToggle={onToggle}
      />
    </Row>
  );
}

function PickGroup({
  group,
  index,
  exclude,
  termName,
  facts,
  onChange,
}: {
  group: PickItem;
  index: CatalogIndex | undefined;
  exclude: ReadonlySet<CourseCode>;
  termName: string;
  facts: (code: CourseCode) => Facts;
  /** null removes the group. */
  onChange: (next: PickItem | null) => void;
}) {
  const max = Math.max(1, group.courses.length);
  const count = Math.min(group.count, max);
  const setCount = (n: number) =>
    onChange({ ...group, count: Math.min(Math.max(1, n), max) });
  return (
    <fieldset
      data-generate-row={group.id}
      aria-label={`Pick ${count} of these`}
      className={cn(
        "flex flex-col gap-1 p-2 ring-1 ring-hairline",
        RADIUS.denseContainer,
      )}
    >
      <div className="flex items-center gap-1 pl-1 text-sm">
        <span>Pick</span>
        <WithTooltip label="One fewer">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="One fewer"
            disabled={count <= 1}
            onClick={() => setCount(count - 1)}
          >
            <Minus />
          </Button>
        </WithTooltip>
        <span className="tnum w-3 text-center font-medium">{count}</span>
        <WithTooltip label="One more">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="One more"
            disabled={count >= max}
            onClick={() => setCount(count + 1)}
          >
            <Plus />
          </Button>
        </WithTooltip>
        <span>of these</span>
        <span className="ml-auto">
          <RemoveButton
            label="Remove this group"
            onRemove={() => onChange(null)}
          />
        </span>
      </div>
      {group.courses.length > 0 ? (
        <RowList
          as="ul"
          divided
          aria-label="Courses to pick from"
          className="-mx-2"
        >
          {group.courses.map((c) => (
            <CourseRow
              key={c.courseCode}
              courseCode={c.courseCode}
              required={null}
              termName={termName}
              {...facts(c.courseCode)}
              onRemove={() =>
                onChange({
                  ...group,
                  courses: group.courses.filter(
                    (x) => x.courseCode !== c.courseCode,
                  ),
                })
              }
            />
          ))}
        </RowList>
      ) : null}
      <CourseField
        index={index}
        exclude={exclude}
        label="Add a course to this group"
        placeholder={
          group.courses.length < 2
            ? "Add two or more courses"
            : "Add another course"
        }
        onAdd={(courseCode) =>
          onChange({ ...group, courses: [...group.courses, { courseCode }] })
        }
      />
    </fieldset>
  );
}
