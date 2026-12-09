import { cn } from "cn";
import { fourYearTermLabel, semesterIds } from "~/core/four-year/terms";
import type { TermId } from "~/core/schema";
import { RADIUS } from "~/ui/radius";

// The first visit's picture of Plan (as Todo's front door shows a week): the
// first two years of the Computer Science sample, drawn like the board's
// read-only semesters, named from the semester you picked above it. Nothing
// in it can be pressed, and it loads nothing: the titles are written here,
// as the sample plan's own courses have them.

type ExampleBlock =
  | {
      kind: "course";
      code: string;
      credits: number;
      title: string;
      genEds?: readonly string[];
    }
  | { kind: "placeholder"; code: string; credits: number; title: string };

/** The first four semesters of `templates/cmsc-2026.json` (a test holds them together). */
export const EXAMPLE_SEMESTERS: readonly (readonly ExampleBlock[])[] = [
  [
    {
      kind: "course",
      code: "MATH140",
      credits: 4,
      title: "Calculus I",
      genEds: ["FSAR", "FSMA"],
    },
    {
      kind: "course",
      code: "CMSC131",
      credits: 4,
      title: "Object-Oriented Programming I",
    },
    {
      kind: "course",
      code: "ENGL101",
      credits: 3,
      title: "Academic Writing",
      genEds: ["FSAW"],
    },
    { kind: "placeholder", code: "DSHU", credits: 3, title: "Humanities" },
  ],
  [
    {
      kind: "course",
      code: "MATH141",
      credits: 4,
      title: "Calculus II",
      genEds: ["FSAR", "FSMA"],
    },
    {
      kind: "course",
      code: "CMSC132",
      credits: 4,
      title: "Object-Oriented Programming II",
    },
    {
      kind: "placeholder",
      code: "FSOC",
      credits: 3,
      title: "Oral Communication",
    },
    {
      kind: "placeholder",
      code: "DSHS",
      credits: 3,
      title: "History and Social Sciences",
    },
  ],
  [
    {
      kind: "course",
      code: "CMSC216",
      credits: 4,
      title: "Introduction to Computer Systems",
    },
    {
      kind: "course",
      code: "CMSC250",
      credits: 4,
      title: "Discrete Structures",
    },
    {
      kind: "placeholder",
      code: "DSNL",
      credits: 4,
      title: "Natural Sciences Lab",
    },
    { kind: "placeholder", code: "SCIS", credits: 3, title: "I-Series" },
  ],
  [
    {
      kind: "course",
      code: "CMSC330",
      credits: 3,
      title: "Organization of Programming Languages",
    },
    { kind: "course", code: "CMSC351", credits: 3, title: "Algorithms" },
    {
      kind: "course",
      code: "MATH240",
      credits: 4,
      title: "Introduction to Linear Algebra",
    },
    { kind: "placeholder", code: "DSHU", credits: 3, title: "Humanities" },
  ],
];

function Block({ block }: { block: ExampleBlock }) {
  return (
    <li
      className={cn(
        "space-y-0.5 border bg-raised px-2 py-1.5",
        RADIUS.block,
        block.kind === "placeholder"
          ? "border-hairline-strong border-dashed"
          : "border-hairline",
      )}
    >
      <span className="flex items-baseline gap-2">
        <span className="min-w-0 truncate font-semibold">
          {block.kind === "course" ? (
            <span className="ident">{block.code}</span>
          ) : (
            <>
              Any <span className="ident">{block.code}</span> course
            </>
          )}
        </span>
        <span className="tnum ml-auto shrink-0 text-muted text-xs">
          {block.credits} cr
        </span>
      </span>
      <span className="block truncate text-muted text-xs">{block.title}</span>
      {block.kind === "course" && block.genEds ? (
        <span className="flex flex-wrap gap-1">
          {block.genEds.map((code) => (
            <span
              key={code}
              className={cn(
                "ident border border-hairline px-1 text-2xs text-muted leading-[14px]",
                RADIUS.control,
              )}
            >
              {code}
            </span>
          ))}
        </span>
      ) : null}
    </li>
  );
}

/**
 * Shown under the first visit's "Example" label (`EmptyExample`), which
 * hides it from screen readers and the pointer.
 */
export function ExamplePlan({ first }: { first: TermId }) {
  const terms = semesterIds(first);
  return (
    // A phone shows the first year; wider, two years side by side.
    <ol className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
      {EXAMPLE_SEMESTERS.map((blocks, i) => {
        const term = terms[i];
        if (!term) return null;
        const credits = blocks.reduce((sum, b) => sum + b.credits, 0);
        return (
          <li
            key={term}
            className={cn(
              "flex min-w-0 flex-col border border-hairline bg-panel",
              RADIUS.denseContainer,
              i > 1 && "max-sm:hidden",
            )}
          >
            <p className="flex items-baseline gap-2 px-2 pt-2 pb-1.5">
              <span className="emph-heading">{fourYearTermLabel(term)}</span>
              <span className="tnum ml-auto text-muted text-xs">
                {blocks.length} courses · {credits} cr
              </span>
            </p>
            <ul className="flex flex-col gap-1 px-1.5 pb-1.5">
              {blocks.map((block, k) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a semester can hold the same placeholder twice
                <Block key={k} block={block} />
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
