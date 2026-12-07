import { useLocation, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
  Bell,
  BookmarkPlus,
  BookOpen,
  CalendarDays,
  CircleCheck,
  LayoutList,
  MessagesSquare,
  Settings,
  UserRound,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import {
  courseSeatsWords,
  PALETTE_GROUP_LABELS,
  type PalettePage,
} from "~/core/palette/palette";
import { courseLocation } from "~/core/routing/course-link";
import { bookmarkCourse } from "~/features/course-details/actions";
import type { ProductId } from "~/lib/products";
import { CourseSearchField, creditsLabel } from "~/ui/course-search";
import { Dialog, DialogContent, DialogTitle } from "~/ui/dialog";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { Kbd } from "~/ui/kbd";
import { ListRow } from "~/ui/list-row";
import { type PaletteItem, usePaletteResults } from "./palette-data";

// One search from anywhere (Round 5, 18B): a box over any page, its results
// grouped in one order (Actions, Courses, Sections, Instructors, Chat
// rooms, To-dos, Pages), the keys in a footer: ↑ ↓ move, Enter opens, Esc
// clears the box, then closes. A raised card near the top on a computer;
// the whole screen on a phone. The words people type mean what they mean in
// every course search box (~/core/search); the rest matches by name.

const PAGE_MARKS: Partial<Record<PalettePage, ProductId | "umbrella">> = {
  "/home": "umbrella",
  "/schedule": "schedule",
  "/schedule/generate": "schedule",
  "/reviews": "reviews",
  "/chat": "chat",
  "/plan": "plan",
  "/todo": "todo",
};

export function Palette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const results = usePaletteResults(query);
  const navigate = useNavigate();
  const pathname = useLocation({ select: (l) => l.pathname });
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;
  const items = results.groups.flatMap((g) => g.items);
  const at = Math.min(active, Math.max(0, items.length - 1));

  const close = () => {
    onOpenChange(false);
    setQuery("");
    setActive(0);
  };

  const pick = (item: PaletteItem | undefined) => {
    if (!item) return;
    close();
    switch (item.kind) {
      case "add":
        bookmarkCourse(item.code);
        return;
      case "schedule":
      case "section":
        void navigate({
          to: "/schedule/course/$code",
          params: { code: item.code },
        });
        return;
      case "course":
        // Where the page can act on it: Plan's drill-in in Plan, else
        // Schedule's (docs/PRODUCT-MODEL.md §2.6).
        void navigate(courseLocation(item.row[0], pathname, null) as never);
        return;
      case "instructor":
        void navigate({ to: "/schedule/search", search: { q: item.name } });
        return;
      case "chat":
        void navigate({ to: "/chat/$course", params: { course: item.code } });
        return;
      case "todo":
        void navigate({
          to: "/todo",
          search: item.item.dueDate ? { date: item.item.dueDate } : {},
        });
        return;
      case "page":
        void navigate({ to: item.to });
        return;
    }
  };

  let index = -1;
  const typed = query.trim() !== "";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else close();
      }}
    >
      <DialogContent
        data-testid="palette"
        className={cn(
          "flex max-w-xl flex-col overflow-hidden p-0",
          // Near the top, so the box doesn't move as results come and go.
          "md:top-[12vh] md:max-h-[min(36rem,76vh)] md:translate-y-0",
          // A phone's whole screen, under the status bar.
          "max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:pt-(--safe-top)",
        )}
      >
        <DialogTitle className="sr-only">Search everything</DialogTitle>
        <div className="flex shrink-0 items-center gap-1 border-hairline border-b pr-2">
          <CourseSearchField
            query={query}
            onQueryChange={(next) => {
              setQuery(next);
              setActive(0);
            }}
            count={items.length}
            active={at}
            onActiveChange={setActive}
            onPick={(i) => pick(items[i])}
            combobox={{ listId, optionId }}
            label="Search everything"
            placeholder="Courses, people, rooms, to-dos, pages"
            tooltip="Search courses by code or title, instructors by name, and your to-dos and Terpsicle's pages"
            className="h-12 flex-1 rounded-none border-0 bg-transparent px-3 text-base shadow-none focus-within:ring-0 md:text-sm"
            autoFocus
          />
          <button
            type="button"
            onClick={close}
            className="h-11 shrink-0 px-2 text-muted text-sm hover:text-fg md:hidden"
          >
            Cancel
          </button>
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label="Results"
          className={cn("min-h-0 flex-1 overflow-y-auto py-2", GLIDE_GROUP)}
        >
          <GlideFill items="[role='option']" />
          {results.groups.map((group) => (
            // biome-ignore lint/a11y/useSemanticElements: a listbox's option group (WAI-ARIA), not a form
            <div
              key={group.id}
              role="group"
              aria-labelledby={`${listId}-${group.id}`}
              className="pb-1"
            >
              <div
                id={`${listId}-${group.id}`}
                className="emph-label px-4 pt-2 pb-1 text-muted text-xs"
              >
                {typed ? PALETTE_GROUP_LABELS[group.id] : "Go to"}
              </div>
              {group.items.map((item) => {
                index += 1;
                const i = index;
                return (
                  <ListRow
                    key={item.id}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === at}
                    state={i === at ? "current" : undefined}
                    onPointerMove={() => {
                      if (i !== at) setActive(i);
                    }}
                    onClick={() => pick(item)}
                    className="cursor-pointer"
                    {...rowParts(item, results.term)}
                  />
                );
              })}
            </div>
          ))}
          {typed && items.length === 0 ? (
            <p className="px-4 py-6 text-center text-muted text-sm">
              {results.loading
                ? "Loading courses…"
                : `Nothing matches “${query.trim()}”.`}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-4 border-hairline border-t px-4 py-2 text-muted text-xs max-md:hidden">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> Move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd> Open
          </span>
          <span className="flex items-center gap-1">
            <Kbd>Esc</Kbd> Close
          </span>
          {results.term ? (
            <span className="ml-auto">Seats for {results.term.name}</span>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A row's lead, lines and trail, by what it is. */
function rowParts(
  item: PaletteItem,
  term: { id: string; name: string } | undefined,
): {
  lead: ReactNode;
  children: ReactNode;
  secondary?: ReactNode;
  trail?: ReactNode;
} {
  const icon = (Icon: typeof Settings) => (
    <Icon size={16} aria-hidden="true" className="text-muted" />
  );
  switch (item.kind) {
    case "add":
      return {
        lead: icon(BookmarkPlus),
        children: (
          <span className="text-sm">
            Add <span className="ident">{item.code}</span> to {item.planName}
          </span>
        ),
      };
    case "schedule":
      return {
        lead: icon(CalendarDays),
        children: (
          <span className="text-sm">
            Try <span className="ident">{item.code}</span>'s sections in
            Schedule
          </span>
        ),
      };
    case "course": {
      const [code, title, min, max] = item.row;
      return {
        lead: icon(BookOpen),
        children: (
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="ident shrink-0 font-semibold text-sm">{code}</span>
            <span className="truncate text-sm">{title}</span>
          </span>
        ),
        trail: (
          <span className="text-muted">
            {item.seats
              ? courseSeatsWords(item.seats)
              : term
                ? `Not in ${term.name}`
                : creditsLabel(min, max)}
          </span>
        ),
      };
    }
    case "section":
      return {
        lead: icon(LayoutList),
        children: (
          <span className="text-sm">
            <span className="ident">
              {item.code}-{item.seats.section}
            </span>
          </span>
        ),
        trail: (
          <span className="text-muted">
            {item.seats.open} of {item.seats.total} open
          </span>
        ),
      };
    case "instructor":
      return {
        lead: icon(UserRound),
        children: <span className="text-sm">{item.name}</span>,
        secondary: item.depts.slice(0, 4).join(", "),
        trail: <span className="text-muted">Search this term</span>,
      };
    case "chat":
      return {
        lead: icon(MessagesSquare),
        children: (
          <span className="text-sm">
            <span className="ident">{item.code}</span> chat
          </span>
        ),
        secondary: item.title,
      };
    case "todo":
      return {
        lead: icon(CircleCheck),
        children: <span className="text-sm">{item.item.title}</span>,
        secondary:
          [
            item.item.courseCode ?? item.item.courseLabel,
            item.item.dueDate ? dueWords(item.item.dueDate) : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined,
      };
    case "page": {
      const mark = PAGE_MARKS[item.to];
      return {
        lead: mark ? (
          <IntegrationLabel product={mark} iconOnly />
        ) : (
          icon(item.to === "/settings/notifications" ? Bell : Settings)
        ),
        children: <span className="text-sm">{item.label}</span>,
      };
    }
  }
}

/** "Due Dec 9". */
function dueWords(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return `Due ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}
