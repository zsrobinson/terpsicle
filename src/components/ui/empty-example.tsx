import type { CSSProperties } from "react";

// What sits faded behind a first visit's card (11B, the owner's pick,
// 2026-12-07): a sketch of what the page will hold, here a made-up week,
// four semesters or a room's messages. It's a drawing, not data: no
// course codes or names that could pass for yours, drawn at 30% under the
// card (./empty-state.tsx), hidden from screen readers and out of reach of
// the pointer and the keyboard.

type Hue = "schedule" | "reviews" | "chat" | "plan" | "todo";

/** A tinted block in a product's soft color, with its line down the edge. */
function tile(hue: Hue): CSSProperties {
  return {
    backgroundColor: `var(--product-${hue}-soft)`,
    borderColor: `var(--product-${hue}-line)`,
  };
}

/** A bar of "text", in the page's own faint ink. */
function Line({ width, className }: { width: string; className?: string }) {
  return (
    <span
      className={`block h-1.5 rounded-full bg-hairline-strong ${className ?? ""}`}
      style={{ width }}
    />
  );
}

const DAYS = 5;

/** Classes in a made-up week: day, start row and length, out of 12 rows. */
const WEEK: readonly { day: number; at: number; rows: number; hue: Hue }[] = [
  { day: 0, at: 1, rows: 2, hue: "schedule" },
  { day: 2, at: 1, rows: 2, hue: "schedule" },
  { day: 4, at: 1, rows: 2, hue: "schedule" },
  { day: 1, at: 3, rows: 3, hue: "plan" },
  { day: 3, at: 3, rows: 3, hue: "plan" },
  { day: 0, at: 6, rows: 2, hue: "chat" },
  { day: 2, at: 6, rows: 2, hue: "chat" },
  { day: 1, at: 8, rows: 3, hue: "todo" },
  { day: 3, at: 8, rows: 3, hue: "todo" },
];

/** Schedule's: a week of classes, Monday to Friday. */
export function ExampleWeek() {
  return (
    <div className="grid h-full grid-cols-5 gap-1.5 p-3">
      {Array.from({ length: DAYS }, (_, day) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
        <div key={day} className="relative border-hairline border-l">
          {WEEK.filter((c) => c.day === day).map((c) => (
            <span
              key={`${c.at}`}
              className="absolute inset-x-0.5 flex flex-col gap-1 rounded-md border-l-2 p-1.5"
              style={{
                ...tile(c.hue),
                top: `${(c.at / 12) * 100}%`,
                height: `${(c.rows / 12) * 100}%`,
              }}
            >
              <Line width="70%" />
              <Line width="45%" />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

const SEMESTERS: readonly Hue[][] = [
  ["schedule", "plan", "chat", "todo"],
  ["plan", "schedule", "todo", "chat"],
  ["chat", "todo", "schedule", "plan"],
  ["todo", "chat", "plan", "schedule"],
];

/** Plan's: four semesters of courses side by side. */
export function ExampleSemesters() {
  return (
    <div className="grid h-full grid-cols-2 gap-3 p-3 sm:grid-cols-4">
      {SEMESTERS.map((courses, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
        <div key={i} className="flex flex-col gap-1.5">
          <Line width="55%" className="mb-1" />
          {courses.map((hue, j) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
              key={j}
              className="flex h-10 flex-col justify-center gap-1 rounded-md border-l-2 px-2"
              style={tile(hue)}
            >
              <Line width="60%" />
              <Line width="35%" />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

const MESSAGES: readonly { mine: boolean; widths: string[] }[] = [
  { mine: false, widths: ["70%", "45%"] },
  { mine: false, widths: ["55%"] },
  { mine: true, widths: ["60%"] },
  { mine: false, widths: ["75%", "65%", "30%"] },
  { mine: true, widths: ["50%", "35%"] },
  { mine: false, widths: ["40%"] },
];

/** Chat's: a room's messages, a few of them yours. */
export function ExampleRoom() {
  return (
    <div className="flex h-full flex-col justify-end gap-3 p-4">
      {MESSAGES.map((m, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
          key={i}
          className={`flex w-3/4 items-start gap-2 ${m.mine ? "self-end" : ""}`}
        >
          <span
            className="size-6 shrink-0 rounded-full border"
            style={tile(m.mine ? "chat" : "plan")}
          />
          <span className="flex flex-1 flex-col gap-1.5 pt-1">
            {m.widths.map((w) => (
              <Line key={w} width={w} />
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}
