import { cn } from "cn";
import { Check } from "lucide-react";
import { type GenEdProgress, genEdState } from "~/core/four-year/gen-ed";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { GroupHeader, ListRow } from "~/ui/list-row";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";

// The GenEd categories (V3 §2.7), in Progress and on a shared plan's page:
// one line per category, with its state in words. A category still short is
// a row to press: it searches for a course that counts. Not an audit.

const GROUPS = [
  "Fundamental Studies",
  "Distributive Studies",
  "I-Series",
  "Diversity",
] as const;

/** A one-line row of facts: 32px, its figure at the same size as its name. */
export const FACT_ROW = "min-h-8 py-1 text-sm max-md:min-h-11";

/**
 * What the GenEds' gliding fill goes to: only a row that does something (a
 * category still short). A met category's row takes no fill (docs/RULES.md,
 * C3).
 */
export const GEN_ED_GLIDE_ITEMS = "[data-glide-item][data-row-target]";

function State({ p }: { p: GenEdProgress }) {
  const { deptsLoading } = useModel();
  // Every category reads short until the plan's courses are in.
  if (deptsLoading)
    return <Skeleton className="inline-block h-3 w-12 align-middle" />;
  const words = genEdState(p);
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-sm",
        p.short > 0 ? "text-warn" : "text-muted",
      )}
    >
      {words === "Done" ? (
        <Check aria-hidden="true" className="size-4 text-ok" />
      ) : null}
      {words}
    </span>
  );
}

function Row({ p, canFind }: { p: GenEdProgress; canFind: boolean }) {
  const nav = usePlanNav();
  const { deptsLoading } = useModel();
  const code = p.searchCodes[0];
  const find = canFind && !deptsLoading && p.short > 0 ? code : undefined;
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
            className="block w-full truncate text-left after:absolute after:inset-0"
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
 * `columns`: a wide page (the shared plan) sets the four groups two by two,
 * Fundamental beside Distributive, rather than one long list whose rows
 * fill a fifth of their width. `nested`: under a section's label
 * (Progress's "GenEds"), each group a step under it.
 */
export function GenEdPanel({
  columns = false,
  nested = false,
  glide = true,
}: {
  columns?: boolean;
  nested?: boolean;
  /**
   * Its own gliding fill over all four groups. Off where the page around it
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
      {GROUPS.map((group, i) => {
        const rows = genEds.progress.filter(
          (p) => p.requirement.group === group,
        );
        // A group of one row that has its name ("I-Series", "Diversity")
        // needs no label: the row says it. It keeps every other row's
        // pitch: no space stands in for the label it doesn't need.
        const only = rows.length === 1 ? rows[0] : undefined;
        const labelled = only?.requirement.label !== group;
        return (
          <section
            key={group}
            aria-label={group}
            className={cn(
              columns && i % 2 === 1 && "md:border-hairline md:border-l",
            )}
          >
            {labelled ? (
              <GroupHeader
                // Under Progress's "GenEds", a step under it: the same
                // small size, a step lighter in weight and ink, so a group
                // never outweighs the section that holds it (docs/RULES.md,
                // T3).
                title={
                  nested ? (
                    <span className="emph-secondary">{group}</span>
                  ) : (
                    group
                  )
                }
                headingLevel={nested ? 4 : 3}
                nested={nested}
                // Groups inside a section are set apart by space and their
                // label, not a rule: the one rule is between Progress's
                // sections (docs/RULES.md, S1, S2).
                className={cn(nested && i > 0 && "mt-1")}
              />
            ) : null}
            <ul>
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
