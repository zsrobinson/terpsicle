import { cn } from "cn";
import { Check } from "lucide-react";
import type { CourseCode, TodoItem } from "~/core/schema";
import { tintStyle } from "~/features/calendar/tint";
import { RADIUS } from "~/ui/radius";
import { todoCourseColors } from "./course-colors";
import { DAY_SHADES } from "./day-shade";
import { TodoItemRow } from "./todo-item";

// The signed-out page's picture of Todo (V3 §3.9): a made-up week, drawn
// like the real one, so someone signed out sees what they'd get. Nothing in
// it can be pressed.

interface SampleItem {
  title: string;
  course: CourseCode | null;
  time: string;
  done?: boolean;
}

const DAYS: readonly {
  name: string;
  full: string;
  items: readonly SampleItem[];
}[] = [
  {
    name: "Mon",
    full: "Monday",
    items: [{ title: "Lab 6", course: "CMSC216", time: "11:59pm", done: true }],
  },
  { name: "Tue", full: "Tuesday", items: [] },
  {
    name: "Wed",
    full: "Wednesday",
    items: [
      { title: "WebAssign 5", course: "MATH240", time: "11:59pm" },
      { title: "Email my advisor", course: null, time: "All day" },
    ],
  },
  {
    name: "Thu",
    full: "Thursday",
    items: [{ title: "Discussion 3", course: "ENGL101", time: "11:59pm" }],
  },
  {
    name: "Fri",
    full: "Friday",
    items: [{ title: "Midterm 1", course: "CMSC216", time: "1pm" }],
  },
  { name: "Sat", full: "Saturday", items: [] },
  {
    name: "Sun",
    full: "Sunday",
    items: [
      { title: "Project 2", course: "CMSC216", time: "11:59pm" },
      { title: "Homework 4", course: "MATH240", time: "11:59pm" },
    ],
  },
];

const WEEKEND = new Set(["Sat", "Sun"]);

/** Shaded as the real week is (./day-shade); the sample has no today. */
const shadeOf = (name: string) =>
  DAY_SHADES[WEEKEND.has(name) ? "weekend" : "weekday"];

const COLORS = todoCourseColors(["CMSC216", "ENGL101", "MATH240"], {});

/** A card as the week draws one: its box, its title, then its time and course. */
function Card({ item }: { item: SampleItem }) {
  const color = item.course ? COLORS[item.course] : undefined;
  return (
    <li
      style={color && !item.done ? tintStyle(color) : undefined}
      className={cn(
        "flex items-start gap-1.5 border px-1.5 py-1.5 text-xs",
        RADIUS.block,
        (item.done || !color) && "border-hairline-strong bg-panel",
        item.done && "text-muted",
      )}
    >
      <span
        className={cn(
          "mt-px flex size-3.5 shrink-0 items-center justify-center border",
          RADIUS.mark,
          item.done
            ? "border-muted bg-muted text-bg"
            : "border-fg/60 bg-raised",
        )}
      >
        {item.done ? <Check size={11} strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block break-words font-medium text-xs",
            item.done && "line-through",
          )}
        >
          {item.title}
        </span>
        <span
          className={cn(
            "tnum mt-0.5 flex flex-wrap gap-x-1",
            !item.done && (color ? "opacity-80" : "text-muted"),
          )}
        >
          {item.course ? <span className="ident">{item.course}</span> : null}
          <span className="whitespace-nowrap">{item.time}</span>
        </span>
      </span>
    </li>
  );
}

/** A sample row as the real list's rows take it. */
function sampleItem(item: SampleItem, uid: string): TodoItem {
  return {
    uid: `sample-${uid}`,
    source: item.course ? "elms" : "own",
    title: item.title,
    courseLabel: item.course,
    courseCode: item.course,
    sectionCode: null,
    kind: "assignment",
    dueAt: null,
    dueDate: null,
    link: null,
  };
}

/**
 * The week, made up: shown under the signed-out page's "Example" label
 * (`EmptyExample`), which hides it from screen readers and the pointer.
 */
export function SampleWeek() {
  return (
    <>
      <div
        className={cn(
          "grid grid-cols-7 overflow-hidden border border-hairline max-lg:hidden",
          RADIUS.inset,
        )}
      >
        {DAYS.map((day) => (
          <div
            key={day.name}
            className={cn(
              "min-h-40 min-w-0 border-hairline border-r last:border-r-0",
              shadeOf(day.name).body.className,
            )}
          >
            <p
              className={cn(
                "emph-label border-hairline border-b px-2 py-1.5 text-xs",
                shadeOf(day.name).head.className,
              )}
            >
              {day.name}
            </p>
            <ul className="space-y-1 p-1">
              {day.items.map((item) => (
                <Card key={item.title} item={item} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      {/* Narrower, the list a phone (or a narrow window) shows: each day's
          name over a card of its rows, as the real week's day cards are
          (./calendar), an empty day its name alone. Nothing to press. */}
      <div className="flex flex-col gap-4 lg:hidden">
        {DAYS.map((day) => (
          <section key={day.name}>
            <div className="flex min-h-11 items-center gap-2 pl-1">
              <span className="emph-heading min-w-0 flex-1 text-sm">
                {day.full}
              </span>
              {day.items.length === 0 ? (
                <span className="emph-meta shrink-0 text-xs">Nothing due</span>
              ) : null}
            </div>
            {day.items.length > 0 ? (
              <ul
                className={cn(
                  "bg-panel px-4 ring-1 ring-hairline",
                  RADIUS.denseContainer,
                )}
              >
                {day.items.map((item, i) => (
                  <TodoItemRow
                    key={item.title}
                    item={sampleItem(item, `${day.name}-${i}`)}
                    done={item.done ?? false}
                    course={item.course}
                    color={item.course ? (COLORS[item.course] ?? null) : null}
                    when={item.time}
                    preview
                  />
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
    </>
  );
}
