import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PanelNote } from "~/components/panel";
import { type CourseCode, courseRoomId } from "~/core/schema";
import { focusToReplace, searchKeyWords } from "~/lib/shortcuts";
import { InlineError } from "~/ui/inline-error";
import { SearchField } from "~/ui/input";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { useChatHome } from "./chat-home";
import type { ChatGo } from "./nav";
import { chatCourseFinderQuery } from "./queries";

// Finding any course's chat from the chat list (V2.md §8.2: course rooms
// are open to anyone signed in), for someone with no classes in a synced
// plan yet. It searches the course index's search file, ranked as every
// course search ranks, and opens the course's room, whose
// header has Join to keep it in the list.

/** As many as fit under the box without scrolling past the scheduler link. */
const SHOWN = 8;

/** A request for the finder's box: the search key's also selects what's in it. */
export interface FinderFocus {
  seq: number;
  replace: boolean;
}

/** The finder on the page with nobody asking for its box. */
export const NOT_ASKED: FinderFocus = { seq: 0, replace: false };

export function CourseFinder({
  go,
  focus = NOT_ASKED,
}: {
  go: ChatGo;
  /** Focuses the box each time it's asked anew ("Find a course"). */
  focus?: FinderFocus;
}) {
  const termId = useChatHome((s) => s.termId);
  const termName = useChatHome(
    (s) => s.terms.find((t) => t.id === s.termId)?.name ?? "this term",
  );
  // Loaded on first use, so /chat's first load doesn't carry every course.
  const [wanted, setWanted] = useState(false);
  const finder = useQuery({ ...chatCourseFinderQuery(), enabled: wanted });
  const findCourses = finder.data ?? null;
  // While it asks again after a failure, it shows the skeleton.
  const failed = finder.isError && !finder.isFetching;
  const [query, setQuery] = useState("");
  const [opening, setOpening] = useState<CourseCode | null>(null);
  /** The last course picked, when it didn't open: not this term's, or not read. */
  const [unopened, setUnopened] = useState<{
    code: CourseCode;
    why: "not-offered" | "failed";
  } | null>(null);
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const typed = query.trim();
  const results = useMemo(
    () => (findCourses ? findCourses(typed).slice(0, SHOWN) : []),
    [findCourses, typed],
  );

  useEffect(() => {
    if (focus.seq === 0) return;
    if (focus.replace) focusToReplace(box.current);
    else box.current?.focus();
  }, [focus]);

  // After a failure, typing, focusing or Try again asks again.
  const wake = () => {
    setWanted(true);
    if (failed) void finder.refetch();
  };

  const open = async (code: CourseCode) => {
    if (!termId || opening) return;
    setOpening(code);
    setUnopened(null);
    // The index lists every term's courses; rooms exist only for this one's.
    const course = await useChatHome
      .getState()
      .ensureCourse(code)
      .catch(() => "failed" as const);
    setOpening(null);
    if (!course || course === "failed") {
      setUnopened({ code, why: course ?? "not-offered" });
      return;
    }
    go({ course: code, room: courseRoomId(termId, code) });
  };

  return (
    <form
      aria-label="Find a course's chat"
      className="flex flex-col gap-2 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const first = results[0];
        if (first) void open(first[0]);
      }}
    >
      <div className="px-4">
        <WithTooltip
          label="Search by course code or title. Enter opens the top course"
          shortcut={searchKeyWords()}
        >
          <SearchField
            ref={box}
            aria-label="Find a course's chat"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setUnopened(null);
              wake();
            }}
            onClear={() => {
              setQuery("");
              setUnopened(null);
              box.current?.focus();
            }}
            onFocus={wake}
            placeholder="CMSC131, algorithms, ENGL…"
            autoComplete="off"
            spellCheck={false}
            aria-controls={`${id}-results`}
          />
        </WithTooltip>
      </div>
      {/* Each state below announces itself (a status). */}
      <div id={`${id}-results`} className="empty:hidden">
        {typed === "" ? null : failed ? (
          <InlineError
            className="px-4 py-0"
            message="We couldn't load the course list. Check your connection and try again."
            onRetry={wake}
            retryTooltip="Load the course list again"
          />
        ) : !findCourses ? (
          <RowSkeleton rows={2} label="Loading courses" density="compact" />
        ) : results.length === 0 ? (
          <PanelNote className="py-0">
            <span role="status">No course matches “{typed}”.</span>
          </PanelNote>
        ) : null}
      </div>
      {typed !== "" && results.length > 0 ? (
        <RowList as="ul" aria-label="Courses">
          {results.map(([code, title]) => (
            <ListRow
              key={code}
              as="li"
              density="compact"
              className={cn(
                "hover:bg-hover max-md:min-h-11",
                opening !== null && "opacity-60",
              )}
            >
              <button
                type="button"
                disabled={opening !== null}
                onClick={() => void open(code)}
                className={cn(
                  ROW_COVER,
                  "flex w-full min-w-0 items-baseline gap-2 text-left text-sm",
                )}
              >
                <span className="ident shrink-0 font-medium">{code}</span>
                <span className="min-w-0 text-muted">{title}</span>
              </button>
            </ListRow>
          ))}
        </RowList>
      ) : null}
      {unopened?.why === "failed" ? (
        <InlineError
          className="px-4 py-0"
          message={`We couldn't load ${unopened.code}. Check your connection and try again.`}
          onRetry={() => void open(unopened.code)}
          retryTooltip={`Open ${unopened.code}'s chat`}
        />
      ) : unopened ? (
        <PanelNote className="py-0">
          <span role="status">
            {unopened.code} isn't offered in {termName}, so it has no chat this
            term.
          </span>
        </PanelNote>
      ) : null}
    </form>
  );
}
