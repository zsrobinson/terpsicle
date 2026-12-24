import { Autocomplete } from "@base-ui/react/autocomplete";
import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRight, ChevronDown } from "lucide-react";
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { courseSlug, instructorSlug } from "~/core/reviews";
import type { CourseCode, InstructorId } from "~/core/schema";
import {
  PLANETTERP_HOME,
  planetTerpCourseUrl,
  planetTerpUrl,
} from "~/core/schema/keys";
import { useIsMobile } from "~/hooks/use-media-query";
import { searchKeyWords } from "~/lib/shortcuts";
import { GlideFill } from "~/ui/glide";
import { InlineError } from "~/ui/inline-error";
import { SearchField } from "~/ui/input";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { POPUP_CARD, POPUP_LAYER, POPUP_MOTION, POSITIONER } from "~/ui/popup";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import {
  browserReader,
  loadCourseFinder,
  loadPlanetTerpIndex,
  useLoaded,
} from "./data";
import { searchResults } from "./page-data";
import {
  SEARCH_LABEL,
  type SearchBoxProps,
  searchPlaceholder,
} from "./search-words";
import { useDemo, useReviewsRoutes } from "./site";

// Reviews' one search (owner, 2026-09-29: the results show "above the page,
// like how you'd expect an autocomplete box to actually do instead of
// replacing the page contents"). Base UI's Autocomplete, in the kit's popup
// card: a combobox over a listbox, ↓ ↑ through the results, Enter to open
// the highlighted one (the first, as you type), Esc to close it and again
// to clear. Instructors and courses are equals; the last row goes to every
// result, `/reviews?q=`, the page search engines and "see all" read.
//
// Three places: the big box on /reviews (`page`), the small one in the
// family bar on every other Reviews page (`bar`), and a phone's sheet
// (`sheet`), where the results sit under the box rather than over the page.
// Its code loads after the page, behind a stand-in box (./search.tsx).

/** Rows of each kind the box shows; every result is a row away. */
const SHOWN = { instructors: 5, courses: 6 } as const;

/** The kinds a box with no results page has opened up, for one query. */
interface Unfolded {
  query: string;
  kinds: readonly (keyof typeof SHOWN)[];
}
const FOLDED: Unfolded = { query: "", kinds: [] };

type Hit =
  | { kind: "instructor"; id: InstructorId; name: string; depts: string[] }
  | { kind: "course"; code: CourseCode; title: string }
  | { kind: "all"; q: string; label: string }
  /** The rest of a group, in place: the thin page has no results page. */
  | { kind: "more"; of: keyof typeof SHOWN; label: string };

/** A hit that goes somewhere. */
type Way = Exclude<Hit, { kind: "more" }>;

interface HitGroup {
  value: string;
  items: Hit[];
}

const hitLabel = (hit: Hit) =>
  hit.kind === "instructor"
    ? hit.name
    : hit.kind === "course"
      ? hit.code
      : hit.kind === "all"
        ? hit.q
        : hit.label;

const hitKey = (hit: Hit) =>
  hit.kind === "instructor"
    ? `i:${hit.id}`
    : hit.kind === "course"
      ? `c:${hit.code}`
      : hit.kind === "all"
        ? `all:${hit.q}`
        : `more:${hit.of}`;

/** The course list and PlanetTerp's index, read once the search is used. */
function useSearchData(wanted: boolean) {
  const demo = useDemo();
  return useLoaded(wanted ? "reviews-search" : null, async () => {
    const reader = demo?.reader ?? (await browserReader());
    const [findCourses, index] = await Promise.all([
      loadCourseFinder(reader),
      loadPlanetTerpIndex(reader).catch(() => null),
    ]);
    return { findCourses, index };
  });
}

/**
 * What the box lists for `query`, in groups; empty until the lists load.
 * `outside` has no page of every result, so a long group says how many more
 * there are, and `unfolded` ones list them all.
 */
function useHits(
  query: string,
  wanted: boolean,
  outside: boolean,
  unfolded: Unfolded,
) {
  const lists = useSearchData(wanted);
  const typed = query.trim();
  const groups = useMemo((): HitGroup[] => {
    if (typed === "" || lists.status !== "ready") return [];
    const { findCourses, index } = lists.data;
    const found = searchResults(
      findCourses,
      index,
      typed,
      outside ? Number.POSITIVE_INFINITY : undefined,
    );
    const open = unfolded.query === typed ? unfolded.kinds : [];
    const shown = (kind: keyof typeof SHOWN) =>
      open.includes(kind) ? undefined : SHOWN[kind];
    const rest = (kind: keyof typeof SHOWN, one: string): Hit[] => {
      const n = found[kind].length - SHOWN[kind];
      return outside && n > 0 && !open.includes(kind)
        ? [
            {
              kind: "more",
              of: kind,
              label: `${n} more ${one}${n === 1 ? "" : "s"}`,
            },
          ]
        : [];
    };
    const dept = found.courses.length > 1 ? found.dept : null;
    const instructors: Hit[] = found.instructors
      .slice(0, shown("instructors"))
      .map(([id, name]) => ({
        kind: "instructor",
        id,
        name,
        depts: index?.instructors[id]?.[1] ?? [],
      }));
    const courses: Hit[] = found.courses
      .slice(0, shown("courses"))
      .map(([code, title]) => ({ kind: "course", code, title }));
    const more =
      found.instructors.length > SHOWN.instructors ||
      found.courses.length > SHOWN.courses;
    const all: Hit = {
      kind: "all",
      q: dept ?? typed,
      label: dept
        ? `Every ${dept} course (${found.courses.length})`
        : `Every result for “${typed}”`,
    };
    return [
      // A department's code is a browse: its whole list leads.
      ...(dept && !outside ? [{ value: "Department", items: [all] }] : []),
      ...(instructors.length > 0
        ? [
            {
              value: "Instructors",
              items: [...instructors, ...rest("instructors", "instructor")],
            },
          ]
        : []),
      ...(courses.length > 0
        ? [
            {
              value: "Courses",
              items: [...courses, ...rest("courses", "course")],
            },
          ]
        : []),
      ...(!dept && more && !outside ? [{ value: "More", items: [all] }] : []),
    ];
  }, [typed, lists, outside, unfolded]);
  return { groups, status: typed === "" ? "ready" : lists.status, lists };
}

/** A result's page on PlanetTerp, for the thin `/reviews` (`outside`). */
function hitOutside(hit: Way): string {
  return hit.kind === "instructor"
    ? planetTerpUrl(hit.id)
    : hit.kind === "course"
      ? planetTerpCourseUrl(hit.code)
      : PLANETTERP_HOME;
}

/** Where a hit goes, as the router's link props. */
function hitLink(hit: Way, routes: ReturnType<typeof useReviewsRoutes>) {
  return hit.kind === "instructor"
    ? { to: routes.page, params: { slug: instructorSlug(hit.id) } }
    : hit.kind === "course"
      ? { to: routes.page, params: { slug: courseSlug(hit.code) } }
      : { to: routes.home, search: { q: hit.q } };
}

export function SearchBox({
  variant,
  initialQuery = "",
  placeholder,
  inputRef,
  onPicked,
  autoFocus = false,
  outside = false,
}: SearchBoxProps) {
  const [query, setQuery] = useState(initialQuery);
  // Typed into before this code came: carry on, results open.
  const [open, setOpen] = useState(autoFocus && initialQuery.trim() !== "");
  const [wanted, setWanted] = useState(initialQuery !== "");
  const phone = useIsMobile();
  const navigate = useNavigate();
  const routes = useReviewsRoutes();
  const [unfolded, setUnfolded] = useState(FOLDED);
  const { status, lists, groups } = useHits(query, wanted, outside, unfolded);
  const typed = query.trim();
  const inline = variant === "sheet";
  const anchor = useRef<HTMLDivElement>(null);

  const own = useRef<HTMLInputElement | null>(null);
  // The stand-in box had focus: this one takes it over.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on mount only
  useEffect(() => {
    if (autoFocus) own.current?.focus();
  }, []);

  // Enter goes to the highlighted result. Typed faster than the lists
  // loaded, nothing is highlighted yet: then it's the first one.
  const highlighted = useRef<Hit | null>(null);
  const go = (hit: Way) => {
    setOpen(false);
    onPicked?.();
    if (outside) window.open(hitOutside(hit), "_blank", "noopener,noreferrer");
    else void navigate(hitLink(hit, routes));
  };
  /** A pick: the router's move, unless a modifier asks the browser for a tab. */
  const pick = (hit: Hit) => (event: MouseEvent<HTMLElement>) => {
    if (hit.kind === "more") {
      setUnfolded((was) => ({
        query: typed,
        kinds: [...(was.query === typed ? was.kinds : []), hit.of],
      }));
      return;
    }
    // A way out is the link's own: the browser opens its tab.
    if (outside) {
      setOpen(false);
      onPicked?.();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    go(hit);
  };

  // Its container is the fill's group (`relative isolate`), the popup's or
  // the sheet's: the highlighted result wears the one gliding fill.
  const list = (
    <>
      <GlideFill />
      {status === "error" ? (
        <div className="p-2">
          <InlineError
            message="Couldn't load the search. Check your connection."
            onRetry={lists.retry}
          />
        </div>
      ) : status === "loading" ? (
        <RowSkeleton rows={3} inset={false} label="Loading the search" />
      ) : (
        <Autocomplete.Empty>
          <p className="px-2 py-3 text-muted">
            No instructor or course matches “{typed}”.
          </p>
        </Autocomplete.Empty>
      )}
      <Autocomplete.List className="outline-none data-empty:hidden">
        {(group: HitGroup) => (
          <Autocomplete.Group
            key={group.value}
            items={group.items}
            className="not-first:mt-1 not-first:border-hairline not-first:border-t not-first:pt-1"
          >
            {group.value === "More" || group.value === "Department" ? null : (
              <Autocomplete.GroupLabel className="emph-meta px-2 pt-1.5 pb-1">
                {group.value}
              </Autocomplete.GroupLabel>
            )}
            <Autocomplete.Collection>
              {(hit: Hit) => (
                <Autocomplete.Item
                  key={hitKey(hit)}
                  value={hit}
                  onClick={pick(hit)}
                  render={
                    hit.kind === "more" ? (
                      <div />
                    ) : outside ? (
                      <a href={hitOutside(hit)} {...OUTSIDE_TAB} />
                    ) : (
                      <Link {...hitLink(hit, routes)} />
                    )
                  }
                  className={cn(
                    // The highlight is the list's gliding fill; a finger, which the
                    // fill skips, gets its own.
                    "flex min-h-9 w-full select-none items-center gap-2 px-2 py-1.5 text-left outline-none pointer-coarse:data-highlighted:bg-hover-weak max-md:min-h-11",
                    RADIUS.row,
                    "text-sm",
                  )}
                >
                  <HitRow hit={hit} />
                  {outside && hit.kind !== "more" ? (
                    <OutsideArrow className="ml-auto size-3 shrink-0 text-muted" />
                  ) : null}
                </Autocomplete.Item>
              )}
            </Autocomplete.Collection>
          </Autocomplete.Group>
        )}
      </Autocomplete.List>
    </>
  );

  const field = (
    <Autocomplete.Input
      ref={(el: HTMLInputElement | null) => {
        own.current = el;
        if (typeof inputRef === "function") inputRef(el);
        else if (inputRef) inputRef.current = el;
      }}
      aria-label={SEARCH_LABEL}
      placeholder={placeholder ?? searchPlaceholder(variant, phone)}
      onFocus={() => setWanted(true)}
      onKeyDown={(event) => {
        const first = groups[0]?.items[0];
        if (
          event.key === "Enter" &&
          !event.nativeEvent.isComposing &&
          highlighted.current === null &&
          first &&
          first.kind !== "more"
        ) {
          event.preventDefault();
          go(first);
        }
      }}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      render={(props) => (
        <SearchField
          {...props}
          onClear={() => {
            setQuery("");
          }}
          large={variant === "page"}
        />
      )}
    />
  );

  return (
    <Autocomplete.Root
      items={groups}
      filter={null}
      itemToStringValue={hitLabel}
      value={query}
      onValueChange={(next, details) => {
        // A pick moves on; the box keeps what was typed.
        if (details.reason === "item-press") return;
        setQuery(next);
      }}
      open={inline ? true : open && typed !== ""}
      onOpenChange={(next, details) => {
        // Outside, `pick` says what a press does: "54 more" stays open.
        if (outside && details.reason === "item-press") return;
        setOpen(next);
      }}
      inline={inline}
      autoHighlight
      onItemHighlighted={(hit) => {
        highlighted.current = hit ?? null;
      }}
      // A modal-free popup: the page stays scrollable and pressable.
      modal={false}
    >
      {/* The whole box, not just its text, is what the results line up with. */}
      <div ref={anchor} className={variant === "bar" ? "w-72 max-w-full" : ""}>
        {variant === "page" ? (
          <WithTooltip
            label="Search by an instructor's name, or a course's code, title or department"
            shortcut={searchKeyWords()}
          >
            {field}
          </WithTooltip>
        ) : variant === "bar" ? (
          <WithTooltip
            label="Search instructors and courses"
            shortcut={searchKeyWords()}
            side="bottom"
          >
            {field}
          </WithTooltip>
        ) : (
          field
        )}
      </div>
      {inline ? (
        <div className="relative isolate min-h-0 flex-1 overflow-y-auto overscroll-y-contain py-2">
          {typed === "" ? (
            <p className="px-2 py-3 text-muted">
              An instructor's name, or a course's code, title or department.
            </p>
          ) : (
            list
          )}
        </div>
      ) : (
        <Autocomplete.Portal>
          <Autocomplete.Positioner
            anchor={anchor}
            sideOffset={6}
            align="start"
            collisionPadding={8}
            {...POSITIONER}
            className={POPUP_LAYER}
          >
            <Autocomplete.Popup
              data-slot="reviews-search-results"
              className={cn(
                POPUP_CARD,
                POPUP_MOTION,
                "relative isolate max-h-[min(30rem,var(--available-height))] w-(--anchor-width) max-w-(--available-width) overflow-y-auto overscroll-contain p-1",
                variant === "bar" && "min-w-[26rem]",
              )}
            >
              {list}
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      )}
    </Autocomplete.Root>
  );
}

/** One result: a name with its departments, or a code with its title. */
function HitRow({ hit }: { hit: Hit }) {
  if (hit.kind === "instructor")
    return (
      <>
        <span className="min-w-0 flex-1 truncate font-medium">{hit.name}</span>
        {hit.depts.length > 0 ? (
          <span className="ident shrink-0 text-muted text-xs">
            {hit.depts.slice(0, 3).join(" · ")}
          </span>
        ) : null}
      </>
    );
  if (hit.kind === "course")
    return (
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="ident shrink-0 font-medium">{hit.code}</span>
        <span className="truncate text-sm text-muted">{hit.title}</span>
      </span>
    );
  if (hit.kind === "more")
    return (
      <>
        <span className="min-w-0 flex-1 truncate text-muted">{hit.label}</span>
        <ChevronDown size={14} aria-hidden="true" className="text-muted" />
      </>
    );
  return (
    <>
      <span className="min-w-0 flex-1 truncate font-medium">{hit.label}</span>
      <ArrowRight size={14} aria-hidden="true" className="text-muted" />
    </>
  );
}
