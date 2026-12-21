import { cn } from "cn";
import { SectionHeader } from "~/components/panel";
import {
  type GenEdProgress,
  type GenEdRequirement,
  genEdState,
  genEdStatus,
} from "~/core/four-year/gen-ed";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";
import { StatusDot } from "./status-mark";

// The GenEd categories (V3 §2.7), in Progress and on a shared plan's page:
// one line per category, with its state in words and a dot in the credit
// meter's colors (an open ring where nothing's planned). One still short is
// a row to press: it searches for a course that counts. Not an audit.

/** The sections, as UMD groups them; its two groups of one share the last. */
const GROUPS = [
  { title: "Fundamental Studies", holds: ["Fundamental Studies"] },
  { title: "Distributive Studies", holds: ["Distributive Studies"] },
  { title: "Other GenEds", holds: ["I-Series", "Diversity"] },
] as const satisfies readonly {
  title: string;
  holds: readonly GenEdRequirement["group"][];
}[];

/** A one-line row of facts: 32px, its figure at the same size as its name. */
export const FACT_ROW = "min-h-8 py-1 text-sm max-md:min-h-11";

/**
 * What the GenEds' gliding fill goes to: only a row that does something (a
 * category still short). A met category's row takes no fill (docs/RULES.md
 * §8).
 */
export const GEN_ED_GLIDE_ITEMS = "[data-glide-item][data-row-target]";

function State({ p }: { p: GenEdProgress }) {
  const { deptsLoading, coursesMissing } = useModel();
  // Every category reads short until the plan's courses are in.
  if (deptsLoading)
    return <Skeleton className="inline-block h-3 w-12 align-middle" />;
  // One that's met is met; the rest can't be said without every course.
  if (coursesMissing && p.short > 0)
    return <span className="text-muted text-sm">–</span>;
  return <span className="text-muted text-sm">{genEdState(p)}</span>;
}

/** The state's dot, once the state can be said. */
function Dot({ p }: { p: GenEdProgress }) {
  const { deptsLoading, coursesMissing } = useModel();
  const unknown = deptsLoading || (coursesMissing && p.short > 0);
  return <StatusDot status={unknown ? "unknown" : genEdStatus(p)} />;
}

function Row({ p, canFind }: { p: GenEdProgress; canFind: boolean }) {
  const nav = usePlanNav();
  const { deptsLoading, coursesMissing } = useModel();
  const code = p.searchCodes[0];
  const find =
    canFind && !deptsLoading && !coursesMissing && p.short > 0
      ? code
      : undefined;
  const name = (
    <>
      {p.requirement.label}{" "}
      <span className="text-muted text-xs">
        {p.requirement.codes.map((c, i) => (
          <span key={c}>
            {i > 0 ? ", " : null}
            <span className="ident">{c}</span>
          </span>
        ))}
      </span>
    </>
  );
  return (
    <ListRow
      as="li"
      data-row-target={find ? "" : undefined}
      className={cn("relative", FACT_ROW)}
      lead={<Dot p={p} />}
      trail={<State p={p} />}
    >
      {find ? (
        <WithTooltip label={`Find ${find} courses`}>
          <button
            type="button"
            onClick={() => {
              nav.go({
                tab: "search",
                gened: find,
                credits: undefined,
                level: undefined,
                wildcard: undefined,
                semester: undefined,
                ...CLOSE_DRILL,
                q: undefined,
              });
              focusSearch();
            }}
            className={cn("block w-full truncate text-left", ROW_COVER)}
          >
            {name}
            <span className="sr-only">, {genEdState(p)}. Find a course</span>
          </button>
        </WithTooltip>
      ) : (
        <span className="block truncate">{name}</span>
      )}
    </ListRow>
  );
}

/**
 * `columns`: a wide page (the shared plan) sets Fundamental beside
 * Distributive, and the last two under them, rather than one long list
 * whose rows fill a fifth of their width.
 */
export function GenEdPanel({
  columns = false,
  glide = true,
}: {
  columns?: boolean;
  /**
   * Its own gliding fill over every group. Off where the page around it
   * draws one over a longer list (Progress, with its credit rows).
   */
  glide?: boolean;
}) {
  const { genEds } = useModel();
  const readOnly = usePlanReadOnly();
  // A short category's row finds a course for it; a shared plan's can't.
  const canFind = !readOnly;
  return (
    // One list, so hover glides across the groups' labels from row to row.
    <div
      className={cn(
        "pb-2",
        glide && GLIDE_GROUP,
        columns && "md:grid md:grid-cols-2",
      )}
    >
      {glide ? <GlideFill items={GEN_ED_GLIDE_ITEMS} /> : null}
      {GROUPS.map(({ title, holds }, i) => {
        const rows = genEds.progress.filter((p) =>
          holds.some((group) => group === p.requirement.group),
        );
        return (
          <section
            key={title}
            aria-label={title}
            className={cn(
              columns && i === 1 && "md:border-hairline md:border-l",
              columns && i === 2 && "md:col-span-2",
            )}
          >
            <SectionHeader
              title={title}
              // Nothing over it in the card's first row.
              className={cn(columns && ["mt-0", "md:mt-0"][i])}
            />
            <ul className={cn(columns && i === 2 && "md:grid md:grid-cols-2")}>
              {rows.map((p) => (
                <Row key={p.requirement.id} p={p} canFind={canFind} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
