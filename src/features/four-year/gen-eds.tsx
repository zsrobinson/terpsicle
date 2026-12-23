import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { SectionHeader } from "~/components/panel";
import { PROGRESS_LABELS } from "~/core/four-year/credits";
import {
  type GenEdProgress,
  genEdNeeded,
  genEdStatus,
  genEdsMetLine,
} from "~/core/four-year/gen-ed";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { CLOSE_DRILL, useModel, usePlanNav } from "./model";
import { focusSearch } from "./search-focus";
import { StatusDot } from "./status-mark";
import { usePlanWorkbench } from "./workbench-store";

// The GenEd categories (V3 §2.7), sorted the way they're read: what the plan
// still needs first, each a row that finds a course for it, then what it
// already meets, folded to one line. In Overview, in Search before anything's
// typed, and whole on a shared plan's page. Not an audit.

/** A one-line row: 32px, its figure at the same size as its name. */
const ROW = "min-h-8 py-1 text-sm max-md:min-h-11";

/** Only a row that does something takes the gliding fill (docs/RULES.md §8). */
const PRESSABLE = "[data-glide-item][data-row-target]";

function useGenEds() {
  const { genEds } = useModel();
  return {
    needed: genEds.progress.filter((p) => p.short > 0),
    met: genEds.progress.filter((p) => p.short === 0),
    metLine: genEdsMetLine(genEds.progress),
  };
}

function Name({ p }: { p: GenEdProgress }) {
  return (
    <>
      {p.requirement.label}{" "}
      <span className="text-muted text-xs">
        {p.requirement.codes.map((code, i) => (
          <Fragment key={code}>
            {i > 0 ? ", " : null}
            <span className="ident">{code}</span>
          </Fragment>
        ))}
      </span>
    </>
  );
}

/** A category still short: what it lacks, and a press finds a course for it. */
function NeededRow({ p, canFind }: { p: GenEdProgress; canFind: boolean }) {
  const nav = usePlanNav();
  const { coursesMissing } = useModel();
  // Without every course it may be met already: it can't be said.
  const needed = coursesMissing ? "–" : genEdNeeded(p);
  const code = coursesMissing || !canFind ? undefined : p.searchCodes[0];
  const inSearch = nav.search.tab === "search";
  return (
    <ListRow
      as="li"
      data-row-target={code ? "" : undefined}
      className={cn("relative", ROW)}
      trail={<span className="text-muted text-sm">{needed}</span>}
    >
      {code ? (
        <WithTooltip label={`Find ${code} courses`}>
          <button
            type="button"
            onClick={() => {
              nav.go({
                tab: "search",
                gened: code,
                credits: undefined,
                level: undefined,
                wildcard: undefined,
                // Search keeps the semester it's already adding to.
                ...(inSearch ? {} : { semester: undefined }),
                ...CLOSE_DRILL,
                q: undefined,
              });
              // A phone's keyboard would cover the courses it just found.
              if (!window.matchMedia(MOBILE_QUERY).matches) focusSearch();
            }}
            className={cn("block w-full truncate text-left", ROW_COVER)}
          >
            <Name p={p} />
            <span className="sr-only">, {needed}. Find a course</span>
          </button>
        </WithTooltip>
      ) : (
        <span className="block truncate">
          <Name p={p} />
        </span>
      )}
    </ListRow>
  );
}

/** A category the plan meets, and how far along what meets it is. */
function MetRow({ p }: { p: GenEdProgress }) {
  const status = genEdStatus(p);
  return (
    <ListRow
      as="li"
      className={ROW}
      trail={
        status ? (
          <span className="flex items-center gap-1.5 text-muted text-sm">
            <StatusDot status={status} />
            {PROGRESS_LABELS[status]}
          </span>
        ) : null
      }
    >
      <span className="block truncate">
        <Name p={p} />
      </span>
    </ListRow>
  );
}

function Rows({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ul aria-label={label} className={className}>
      {children}
    </ul>
  );
}

/** What the plan still needs, then what it meets behind one line. */
export function GenEds() {
  const { needed, met, metLine } = useGenEds();
  const { coursesMissing } = useModel();
  const open = usePlanWorkbench((s) => s.metGenEdsOpen);
  return (
    <section aria-label="GenEds" className={GLIDE_GROUP}>
      <GlideFill items={PRESSABLE} />
      <SectionHeader
        title="GenEds"
        count={
          needed.length > 0 && !coursesMissing
            ? `${needed.length} left`
            : undefined
        }
      />
      {needed.length > 0 ? (
        <Rows label="GenEds you still need">
          {needed.map((p) => (
            <NeededRow key={p.requirement.id} p={p} canFind />
          ))}
        </Rows>
      ) : null}
      {metLine ? (
        <>
          <ListRow as="div" data-row-target="" className={cn("relative", ROW)}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() =>
                usePlanWorkbench.setState({ metGenEdsOpen: !open })
              }
              className={cn(
                "flex w-full items-center gap-1.5 text-left text-muted",
                ROW_COVER,
              )}
            >
              <span className="truncate">{metLine}</span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-3.5 shrink-0 transition-transform duration-(--dur-slow) ease-out",
                  !open && "-rotate-90",
                )}
              />
            </button>
          </ListRow>
          {open ? (
            <Rows label="GenEds your plan meets">
              {met.map((p) => (
                <MetRow key={p.requirement.id} p={p} />
              ))}
            </Rows>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/**
 * Search before anything's typed: the GenEds the plan still needs, as places
 * to start. Null when there are none.
 */
export function useGenEdStarts(): ReactNode {
  const { deptsLoading, coursesMissing } = useModel();
  const { needed } = useGenEds();
  if (deptsLoading || coursesMissing || needed.length === 0) return null;
  return (
    <section aria-label="GenEds you still need" className={GLIDE_GROUP}>
      <GlideFill items={PRESSABLE} />
      <SectionHeader title="GenEds you still need" />
      <Rows label="GenEds you still need">
        {needed.map((p) => (
          <NeededRow key={p.requirement.id} p={p} canFind />
        ))}
      </Rows>
    </section>
  );
}

/** A shared plan's GenEds, all of them, what's needed beside what's met. */
export function SharedGenEds() {
  const { needed, met } = useGenEds();
  const both = needed.length > 0 && met.length > 0;
  // One list alone fills the width in two columns, rather than one whose
  // rows' ends are half a page apart.
  const alone = both ? undefined : "md:grid md:grid-cols-2";
  return (
    <div className={cn("pb-2", both && "md:grid md:grid-cols-2")}>
      {needed.length > 0 ? (
        <section aria-label="Still needed">
          <SectionHeader title="Still needed" className="mt-0" />
          <Rows label="GenEds still needed" className={alone}>
            {needed.map((p) => (
              <NeededRow key={p.requirement.id} p={p} canFind={false} />
            ))}
          </Rows>
        </section>
      ) : null}
      {met.length > 0 ? (
        <section
          aria-label="In the plan"
          className={cn(both && "md:border-hairline md:border-l")}
        >
          <SectionHeader
            title="In the plan"
            className={both ? "md:mt-0" : "mt-0"}
          />
          <Rows label="GenEds in the plan" className={alone}>
            {met.map((p) => (
              <MetRow key={p.requirement.id} p={p} />
            ))}
          </Rows>
        </section>
      ) : null}
    </div>
  );
}
