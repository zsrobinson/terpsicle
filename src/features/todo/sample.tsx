import { cn } from "cn";
import type { CourseCode } from "~/core/schema";
import { RADIUS } from "~/ui/radius";
import { AgendaDay, CardList, DayName } from "./calendar";
import { todoCourseColors } from "./course-colors";
import { TaskFace } from "./task-card";
import { TodoCheckbox } from "./todo-item";

// The signed-out page's picture of Todo (V3 §3.9): a made-up week in the real
// one's cards, so someone signed out sees what they'd get. Nothing in it can
// be pressed.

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

const COLORS = todoCourseColors(["CMSC216", "ENGL101", "MATH240"], {});

function SampleCards({ items }: { items: readonly SampleItem[] }) {
  return (
    <CardList>
      {items.map((item) => (
        <TaskFace
          key={item.title}
          title={item.title}
          done={item.done ?? false}
          course={item.course}
          color={item.course ? (COLORS[item.course] ?? null) : null}
          time={item.time}
          checkbox={
            <TodoCheckbox
              title={item.title}
              done={item.done ?? false}
              sample
              className="-m-3.5 -mt-3 md:-m-2 md:-mt-1.5"
            />
          }
        />
      ))}
    </CardList>
  );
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
            className="min-h-48 min-w-0 border-hairline border-r last:border-r-0"
          >
            <div className="flex h-10 items-center border-hairline border-b px-3">
              <DayName weekday={day.name} when="ahead" />
            </div>
            <div className="p-1">
              <SampleCards items={day.items} />
            </div>
          </div>
        ))}
      </div>
      {/* Narrower, the list a phone shows: the days with something due. */}
      <div className="lg:hidden">
        {DAYS.filter((day) => day.items.length > 0).map((day) => (
          <AgendaDay
            key={day.name}
            head={<DayName weekday={day.full} when="ahead" />}
          >
            <SampleCards items={day.items} />
          </AgendaDay>
        ))}
      </div>
    </>
  );
}
