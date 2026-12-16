import { cn } from "cn";
import { PanelNote } from "~/components/panel";
import {
  type GenEdProgress,
  genEdProgressLabel,
} from "~/core/four-year/gen-ed";
import { Button } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { GroupHeader, ListRow } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";

// The GenEd categories (V3 §2.7), in Progress and on a shared plan's page:
// one row per category, done and planned against what it needs, and "Find
// a course" for one that's short. Not an audit.

const GROUPS = [
  "Fundamental Studies",
  "Distributive Studies",
  "I-Series",
  "Diversity",
] as const;

/**
 * One square per course the category needs: filled done, half planned, open
 * still needed. As wide as the widest (two), so every row's name starts in
 * the same place.
 */
function Pips({ p }: { p: GenEdProgress }) {
  const planned = p.inProgress + p.planned;
  return (
    <span aria-hidden="true" className="flex w-[18px] justify-end gap-0.5">
      {Array.from({ length: p.requirement.needed }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: pips are positional
          key={i}
          className={cn(
            "size-2 border",
            i < p.done
              ? "border-product-plan bg-product-plan"
              : i < p.done + planned
                ? "border-product-plan bg-product-plan-soft"
                : "border-hairline-strong",
          )}
        />
      ))}
    </span>
  );
}

/**
 * What the GenEds' gliding fill goes to: only a row that does something (a
 * short category, whose whole row is its "Find"). A met category's row does
 * nothing, so it takes no fill (docs/RULES.md, C3).
 */
export const GEN_ED_GLIDE_ITEMS = "[data-glide-item][data-row-target]";

function Row({ p, canFind }: { p: GenEdProgress; canFind: boolean }) {
  const nav = usePlanNav();
  const met = p.short === 0;
  const code = p.searchCodes[0];
  const find = canFind && !met && code !== undefined;
  return (
    <ListRow
      as="li"
      // The whole row is "Find"'s target: its button covers the row.
      data-row-target={find ? "" : undefined}
      className={cn(find && "relative")}
      secondary={<span className="tnum">{genEdProgressLabel(p)}</span>}
      // The pips sit at the row's right end, where Credits' figures sit, on
      // every row: a short category's "Find" goes before them, so they
      // never move as categories fill (review round 20: while the plan's
      // courses loaded, every category was short, so a Find column stood
      // beside them; once in, it went and four rows' pips jumped 68px
      // right at 0.81s).
      trail={
        <span className="flex items-center justify-end gap-2">
          {find && code ? (
            <WithTooltip label={`Search for ${code} courses`}>
              <Button
                variant="ghost"
                size="row"
                // Covers the row, so a click anywhere on it finds a course
                // (the row's pointer and fill). Positioned by the row, not
                // the button: no press nudge, which would make the button
                // the cover's box mid-click and lose the click.
                className="static before:absolute before:inset-0 active:not-aria-[haspopup]:translate-none"
                aria-label={`Find ${/^[AEFHILMNORSX]/.test(code) ? "an" : "a"} ${code} course`}
                onClick={() => {
                  nav.go({
                    tab: "search",
                    gened: code,
                    credits: undefined,
                    level: undefined,
                    wildcard: undefined,
                    semester: undefined,
                    ...CLOSE_DRILL,
                    q: undefined,
                  });
                  focusSearch();
                }}
              >
                Find
              </Button>
            </WithTooltip>
          ) : null}
          <Pips p={p} />
        </span>
      }
    >
      <span className="block truncate">
        {p.requirement.label}{" "}
        {/* The comma in the text face: a mono one is a whole cell wide,
            and read as "DSNL , DSNS". */}
        <span className="text-muted text-xs">
          {p.requirement.codes.map((c, i) => (
            <span key={c}>
              {i > 0 ? ", " : null}
              <span className="ident">{c}</span>
            </span>
          ))}
        </span>
      </span>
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
    <div className="pb-2">
      {/* One list, so hover glides across the groups' labels from row to
          row (~/ui/glide). */}
      <div
        className={cn(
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
      {/* Not an audit: Progress names the degree audit at its foot. */}
      <PanelNote className="text-xs">
        Counted from the GenEd codes Testudo gives each course.
      </PanelNote>
    </div>
  );
}
