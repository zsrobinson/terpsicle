import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { Link2 } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { OfferingStrip, stripSpan } from "~/components/offering-strip";
import { formatGpa } from "~/core/grades/grades";
import {
  BUILT,
  DUE,
  FOUND,
  OPEN,
  PROMPTS,
  type PromptId,
  RAN,
  RAN_WORDS,
  TEACHING,
} from "~/core/mcp/samples";
import { creditsLabel } from "~/core/plans/credits";
import type { CourseColor } from "~/core/schema";
import { dotStyle } from "~/features/calendar/tint";
import { MiniWeek } from "~/features/generate/mini-week";
import { copyText } from "~/features/share/clipboard";
import { useSettleInView } from "~/hooks/use-settle-in-view";
import { CopyIconButton } from "~/ui/copy-button";
import { CourseResultRow } from "~/ui/course-search";
import { HairlineFrame } from "~/ui/hairline-frame";
import { ListRow, RowList, RowSize } from "~/ui/list-row";
import { PhraseLine } from "~/ui/phrase-line";
import { RADIUS } from "~/ui/radius";
import { StarMark } from "~/ui/stars";
import { PROSE_LINK } from "./legal";

// "Try asking" on `/agents`: what the MCP server can do, drawn as the chats
// it makes possible. Each capability is named, then asked for in a question
// that copies, then answered in the shape its tools answer in
// (~/core/mcp/samples), out of our own rows, week and offering strip.

/** What the server can do, a prompt to a tool or two (docs/MCP.md). */
const CAPABILITIES: readonly {
  id: PromptId;
  name: string;
  what: string;
  answer: ReactNode;
}[] = [
  {
    id: "find",
    name: "Find courses",
    what: "By words, department, gen-ed, level or credits, and only the ones that fit around classes you already have.",
    answer: <FoundCourses />,
  },
  {
    id: "compare",
    name: "Compare instructors",
    what: "Ratings and past grades from PlanetTerp, and who taught a course before.",
    answer: <ComparedInstructors />,
  },
  {
    id: "build",
    name: "Build schedules",
    what: "Weeks with no conflicts from a list of courses, or a check of sections you picked.",
    answer: <BuiltSchedule />,
  },
  {
    id: "sections",
    name: "Read sections",
    what: "Meeting times, rooms, instructors, and Testudo's live seat counts with the time they're from.",
    answer: <OpenSections />,
  },
  {
    id: "ahead",
    name: "Plan ahead",
    what: "Whether a course is likely to run in a later term.",
    answer: <OfferedTerms />,
  },
  {
    id: "yours",
    name: "Use your own Terpsicle",
    what: "Your schedules, four-year plan, Todo and seat watches, once you sign in.",
    answer: <DueThisWeek />,
  },
];

export function AgentPrompts() {
  return (
    <ul className="flex flex-col gap-8 pt-1">
      {CAPABILITIES.map((c) => (
        <li key={c.id} className="flex flex-col gap-4">
          <div>
            <h3 className="emph-label">{c.name}</h3>
            <p className="emph-secondary text-sm">{c.what}</p>
          </div>
          <Question text={PROMPTS[c.id]} />
          <Answer>{c.answer}</Answer>
        </li>
      ))}
    </ul>
  );
}

/** Your side of the chat: the question in a bubble, and Copy beside it. */
function Question({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-end gap-1">
      <CopyIconButton
        copy={() => copyText(text)}
        label="Copy this question"
        said="Copied. Paste it into Claude, ChatGPT or Gemini."
      />
      <p
        className={cn(
          "max-w-lg bg-panel px-4 py-2 text-pretty",
          RADIUS.container,
        )}
      >
        <span className="sr-only">You ask: </span>
        {text}
      </p>
    </div>
  );
}

/**
 * The app's side, which settles in as you reach it: from its top edge, so
 * its place is reached when it is.
 */
function Answer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const waiting = useSettleInView(ref);
  return (
    <div
      ref={ref}
      data-sample-answer=""
      className={cn(
        "flex origin-top flex-col gap-3 print:scale-none print:opacity-100",
        // It goes unseen at once, below the fold, and only settling moves.
        // Tab reaches a link in it before the scroll does: then it's simply
        // there: focus is never on what isn't drawn.
        waiting
          ? "scale-98 opacity-0 focus-within:scale-100 focus-within:opacity-100"
          : "transition-[opacity,scale] duration-(--dur-slow) ease-out",
      )}
    >
      <span className="sr-only">A sample answer: </span>
      {/* Pieces of the app, so at the app's size, not the page's. */}
      <RowSize size="panel">{children}</RowSize>
    </div>
  );
}

// What an answer shows is in the kit's `HairlineFrame`, not its
// `EmptyExample` (docs/RULES.md §9): that's a drawing of what a page will
// hold, kept from screen readers. These are the page's own content, read out
// like the rest of it, and the caption over them says they're samples.

function Rows({ label, children }: { label: string; children: ReactNode }) {
  return (
    <HairlineFrame>
      <RowList as="ul" divided glide={false} aria-label={label}>
        {children}
      </RowList>
    </HairlineFrame>
  );
}

function FoundCourses() {
  return (
    <>
      <p>
        These four fit around both, with nothing on Monday, Wednesday or Friday.
      </p>
      <Rows label="Courses that fit">
        {FOUND.map((c) => (
          <CourseResultRow
            key={c.code}
            as="li"
            align="start"
            code={c.code}
            title={c.title}
            credits={c.credits}
            genEds={c.genEds}
            meta={c.fit === 1 ? "1 section fits" : `${c.fit} sections fit`}
          />
        ))}
      </Rows>
      {/* Every DSHU course there is now: a link that never goes stale. */}
      <Link
        to="/schedule/search"
        search={{ gened: "DSHU" }}
        className={cn("w-fit text-sm", PROSE_LINK)}
      >
        Open in Schedule
      </Link>
    </>
  );
}

function ComparedInstructors() {
  return (
    <>
      <p>
        Two people teach it in Spring 2027. Jonah Hollis is rated higher, and
        Farid Kincaid's classes got higher grades.
      </p>
      <Rows label="Instructors of CMSC131">
        {TEACHING.map((i) => (
          <ListRow
            key={i.name}
            as="li"
            align="start"
            secondary={
              <Facts
                phrases={[
                  `Average GPA ${formatGpa(i.averageGpa)}`,
                  `${i.percentAOrB}% got an A or B`,
                ]}
              />
            }
            trail={<Rating rating={i.rating} reviews={i.reviews} />}
          >
            <p className="emph-label text-sm">{i.name}</p>
          </ListRow>
        ))}
      </Rows>
      <Link
        to="/schedule/course/$code"
        params={{ code: "CMSC131" }}
        className={cn("w-fit text-sm", PROSE_LINK)}
      >
        CMSC131 in Schedule
      </Link>
    </>
  );
}

function Rating({ rating, reviews }: { rating: number; reviews: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-muted">
      <StarMark />
      <span className="sr-only">
        {rating} from {reviews} reviews
      </span>
      <span aria-hidden="true">
        <span className="text-fg">{rating.toFixed(1)}</span> ({reviews})
      </span>
    </span>
  );
}

/** A row's facts, wrapped between them: the box clips a line's first "·". */
function Facts({ phrases }: { phrases: readonly ReactNode[] }) {
  return (
    <span className="tnum block overflow-hidden">
      <PhraseLine phrases={phrases} />
    </span>
  );
}

const BUILT_INDEX = {
  sections: new Map(
    BUILT.sections.map((s) => [
      s.key,
      { course: { code: s.code }, section: s.section },
    ]),
  ),
};
const BUILT_COLORS = Object.fromEntries(
  BUILT.sections.map((s) => [s.code, s.color]),
);

function BuiltSchedule() {
  return (
    <>
      <p>
        This one has the best-rated instructors: {creditsLabel(BUILT.credits)},
        all on Monday, Wednesday and Friday, done by 2:50pm.
      </p>
      <HairlineFrame>
        <div className="flex max-md:flex-col">
          <div className="h-32 shrink-0 p-3 md:w-56 md:border-hairline md:border-r">
            <MiniWeek
              sections={BUILT.sections.map((s) => s.key)}
              index={BUILT_INDEX}
              colors={BUILT_COLORS}
            />
          </div>
          <ul
            aria-label="Its classes"
            className="flex min-w-0 flex-1 flex-col justify-center gap-2 px-4 py-3 text-sm max-md:pt-0"
          >
            {BUILT.sections.map((s) => (
              <li key={s.key} className="flex items-baseline gap-2">
                <Dot color={s.color} />
                <span className="ident shrink-0 font-medium">
                  {s.key.replace("-", " ")}
                </span>
                <span className="tnum ml-auto text-right text-muted text-xs">
                  {s.when}
                </span>
              </li>
            ))}
          </ul>
        </div>
        {/* What the link is, not a link: a sample's sections don't outlive
            their term, so it would open onto nothing. */}
        <p className="flex items-center gap-2 border-hairline border-t px-4 py-2 text-muted text-xs">
          <Link2 size={14} aria-hidden="true" className="shrink-0" />A link that
          opens it in Schedule
        </p>
      </HairlineFrame>
    </>
  );
}

function Dot({ color }: { color: CourseColor }) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-2 shrink-0", RADIUS.dot)}
      style={dotStyle(color)}
    />
  );
}

function OpenSections() {
  return (
    <>
      <p>Three of the four, as of {OPEN.asOf}. 0401 has the most room.</p>
      <Rows label="Open sections of CMSC351">
        {OPEN.sections.map((s) => (
          <ListRow
            key={s.code}
            as="li"
            align="start"
            secondary={
              <Facts
                phrases={[
                  s.when,
                  <span key="who" className="inline-flex items-center gap-1">
                    {s.who} <StarMark /> {s.rating.toFixed(1)}
                  </span>,
                ]}
              />
            }
            trail={
              <span className="text-muted">
                <span className="text-fg">{s.open} open</span> of {s.total}
              </span>
            }
          >
            <p className="ident font-medium text-sm">{s.code}</p>
          </ListRow>
        ))}
      </Rows>
    </>
  );
}

function OfferedTerms() {
  return (
    <>
      <p>
        Unlikely. CMSC452 usually runs in spring only, so Spring 2028 is
        likelier.
      </p>
      <HairlineFrame className="flex flex-col gap-2 px-4 py-3">
        <OfferingStrip
          cells={RAN}
          label={`When CMSC452 ran, ${stripSpan(RAN)}`}
          className="self-start"
        />
        <p className="text-muted text-xs">{RAN_WORDS}</p>
      </HairlineFrame>
    </>
  );
}

function DueThisWeek() {
  return (
    <>
      <p>Three things, and the first is Wednesday.</p>
      <Rows label="Due this week">
        {DUE.map((d) => (
          <ListRow
            key={d.title}
            as="li"
            align="start"
            lead={
              <span className="flex h-5 items-center">
                <Dot color={d.color} />
              </span>
            }
            secondary={<span className="ident">{d.course}</span>}
            trail={<span className="text-muted">{d.when}</span>}
          >
            <p className="text-sm">{d.title}</p>
          </ListRow>
        ))}
      </Rows>
    </>
  );
}
