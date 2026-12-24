import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { X } from "lucide-react";
import { useEffect, useId, useMemo, useRef } from "react";
import { termTagOf } from "~/core/catalog/term-tag";
import { columnCreditsLabel } from "~/core/four-year/credits";
import { displayTitle } from "~/core/four-year/display-title";
import { detectFourYearProblems } from "~/core/four-year/problems";
import { fourYearTermLabel, latestTermOf } from "~/core/four-year/terms";
import {
  buildTranscriptImport,
  EMPTY_TRANSCRIPT_CHECKS,
  fitsEquivalentPattern,
  importReplaceTerms,
  normalizeCourseCode,
  pendingChoices,
  rowCode,
  rowIncluded,
  type TranscriptChecks,
  type TranscriptRow,
  transcriptRows,
} from "~/core/four-year/transcript";
import {
  type CourseSearchRow,
  GEN_ED_LABELS,
  type GenEdCode,
  type TranscriptSkipReason,
} from "~/core/schema";
import type {
  FourYearDoc,
  FourYearTerm,
  FourYearTermStatus,
} from "~/core/schema/four-year";
import { countWords, listWords } from "~/core/words";
import { useIsMobile } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { modKey } from "~/lib/shortcuts";
import { newLocalId } from "~/state/ids";
import { Button } from "~/ui/button";
import { DENSE_CARD_SURFACE } from "~/ui/card";
import { Checkbox } from "~/ui/checkbox";
import { InlineError } from "~/ui/inline-error";
import { Input, Textarea } from "~/ui/input";
import { ROW_GAP } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { SegmentedControl } from "~/ui/segmented-control";
import { TermTag } from "~/ui/term-tag";
import { WithTooltip } from "~/ui/tooltip";
import { importTranscript } from "./actions";
import { creditKind } from "./credit-panel";
import { loadCourseLookup, loadCourseSearch, useCourseSearch } from "./data";
import {
  chooseGenEd,
  mapRow,
  resetTranscriptImport,
  setImportStatus,
  setTranscriptText,
  toggleRow,
  useTranscriptImport,
} from "./import-state";
import { useModel, usePlanNav } from "./model";
import { activeDoc, useFourYear } from "./store";
import { showBoard } from "./workbench-store";

// Import (`/plan/import`, docs/V3.md §2.10, docs/PRODUCT-MODEL.md §3): a
// reading page of steps, each a section: copy the transcript, paste it,
// then check what will be added, with "Add 14 courses" at the end. The
// paste lives in memory (./import-state) and nowhere else: never stored,
// sent, logged or put in the URL, and gone once the import is done or the
// page is left. While checking, the only thing fetched is the search file
// every visit loads anyway, so nothing about the paste leaves the browser
// until the import. Analytics get counts and a boolean.

const IMPORT_INPUT_ID = "plan-import-paste";

/** The paste step's heading, which names the field under it. */
const IMPORT_LABEL_ID = "plan-import-paste-label";

const TESTUDO_URL = "https://app.testudo.umd.edu";

/** How long a paste sits still before `transcript_parsed` counts it. */
const PARSED_EVENT_MS = 1500;

const SKIP_REASONS: Record<TranscriptSkipReason, string> = {
  withdrawn: "Withdrawn (W), so it's left out.",
  dropped: "Dropped, so it's left out.",
  "no-credit": "No credit granted, so it's left out.",
  "not-evaluated":
    "UMD hasn't finished evaluating it, so there's no credit yet and it's left out.",
  // Unreadable lines have nothing to import, so they're never rows; the
  // record needs the key.
  unreadable: "We couldn't read this line.",
};

const cr = (n: number) => countWords(n, "credit", "credits");

/** Every course's search row by code: the one file the check step reads. */
function useSearchRows(): ReadonlyMap<string, CourseSearchRow> | null {
  const { rows } = useCourseSearch();
  return useMemo(
    () => (rows ? new Map(rows.map((r) => [r[0], r])) : null),
    [rows],
  );
}

function ChoiceGroup({
  row,
  group,
  name,
  checks,
  onChoose,
}: {
  row: TranscriptRow;
  group: number;
  name: string;
  checks: TranscriptChecks;
  onChoose: (code: GenEdCode) => void;
}) {
  const options = row.line.genEds[group] ?? [];
  const chosen = checks.choices[row.key]?.[group];
  return (
    <div
      className="flex flex-wrap items-center gap-1.5 pt-1"
      // Where "Pick a GenEd" under the paste takes you.
      data-unpicked={chosen === undefined ? "" : undefined}
    >
      <span aria-hidden="true" className="text-muted text-xs">
        Counts as
      </span>
      <SegmentedControl<GenEdCode | "">
        label={`${name} counts as`}
        // Nothing's chosen until the person picks: Testudo says "or".
        value={chosen ?? ""}
        onValueChange={(code) => {
          if (code !== "") onChoose(code);
        }}
        options={options.map((o) => {
          const label = GEN_ED_LABELS[o.code];
          return {
            value: o.code,
            label: (
              <span className="ident">
                {o.code}
                {o.condition ? "*" : ""}
              </span>
            ),
            hint: `Count ${name} for ${o.code}${label ? ` (${label})` : ""}${o.condition ? `, ${o.condition}` : ""}`,
          };
        })}
      />
      {chosen === undefined ? (
        <span className="text-muted text-xs">Pick one</span>
      ) : null}
    </div>
  );
}

function MappingField({
  row,
  text,
  search,
  onType,
}: {
  row: TranscriptRow;
  text: string;
  search: ReadonlyMap<string, CourseSearchRow> | null;
  onType: (text: string) => void;
}) {
  const id = useId();
  const listId = useId();
  const pattern = row.line.equivalentPattern;
  const code = normalizeCourseCode(text);
  const known = code ? search?.get(code) : undefined;
  const suggestions = useMemo(() => {
    if (!pattern || !search) return [];
    return [...search.values()]
      .filter((r) => fitsEquivalentPattern(r[0], pattern))
      .slice(0, 50);
  }, [pattern, search]);
  const kind =
    row.line.via === "ap"
      ? "AP credit"
      : row.line.via === "exam"
        ? "exam credit"
        : "transfer credit";
  return (
    <div className="space-y-1 pt-1">
      <label htmlFor={id} className="block text-muted text-xs">
        {pattern
          ? `Testudo lists it as ${pattern}. `
          : "It has no UMD course. "}
        Which UMD course does it count as, if any?
      </label>
      <WithTooltip label="A UMD course code, like CHEM131. Leave it empty to keep it as credit with no course.">
        <Input
          id={id}
          list={suggestions.length > 0 ? listId : undefined}
          value={text}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => onType(event.target.value)}
          placeholder={pattern ? `${pattern.slice(0, 5)}…` : "Optional"}
          className="ident w-36 uppercase placeholder:font-sans placeholder:normal-case"
        />
      </WithTooltip>
      {suggestions.length > 0 ? (
        <datalist id={listId}>
          {suggestions.map((r) => (
            <option key={r[0]} value={r[0]}>
              {r[1]}
            </option>
          ))}
        </datalist>
      ) : null}
      <p className="text-muted text-xs" aria-live="polite">
        {text.trim() === ""
          ? `It imports as ${kind}, ${cr(row.line.credits)}.`
          : code === null
            ? "Type a course code, like CHEM131."
            : known
              ? `Counts as ${code}, ${known[1]}.`
              : search
                ? `${code} isn't in Testudo. Pick a course Testudo lists, or leave it empty.`
                : `Counts as ${code}.`}
      </p>
    </div>
  );
}

function Row({
  row,
  checks,
  search,
  mappingText,
  onToggle,
  onChoose,
  onMap,
}: {
  row: TranscriptRow;
  checks: TranscriptChecks;
  search: ReadonlyMap<string, CourseSearchRow> | null;
  mappingText: string;
  onToggle: () => void;
  onChoose: (group: number, code: GenEdCode) => void;
  onMap: (text: string) => void;
}) {
  const { line } = row;
  const included = rowIncluded(row, checks);
  const code = rowCode(row, checks);
  const title = displayTitle(line.title);
  const name = line.code ?? title;
  const catalog = line.code ? search?.get(line.code) : undefined;
  const unknown = line.code !== null && search !== null && !catalog;
  const grade = line.grade;
  const groups = line.genEds
    .map((g, i) => (g.length > 1 ? i : -1))
    .filter((i) => i !== -1);
  const kind = line.via === "umd" ? null : creditKind({ via: line.via });
  return (
    <li className={cn("px-2", ROW_GAP)}>
      {/* The board's own row, its checkbox first. */}
      <div className="flex h-8 items-center gap-3 text-sm max-md:h-11">
        <Checkbox
          tooltip={included ? `Leave ${name} out` : `Import ${name}`}
          checked={included}
          onChange={onToggle}
          aria-label={`Import ${name}`}
          // 44px to hit on a phone, hanging over the row's padding rather
          // than pushing its words.
          className="-mr-1 max-md:-mx-3 max-md:size-11"
        />
        <span
          className={cn(
            "shrink-0 font-medium",
            line.code === null ? "max-w-[60%] truncate" : "ident min-w-[8ch]",
            !included && "text-muted",
          )}
        >
          {line.code ?? title}
        </span>
        <span className="min-w-0 flex-1 truncate text-muted">
          {line.code === null ? kind : (catalog?.[1] ?? title)}
          {line.code !== null && kind ? ` · ${kind}` : null}
        </span>
        {grade ? (
          <span data-private className="min-w-[2ch] shrink-0 font-medium">
            {grade}
          </span>
        ) : null}
        <span className="tnum min-w-6 shrink-0 text-right text-muted">
          {line.credits}
          <span className="sr-only"> credits</span>
        </span>
      </div>
      {/* What it needs from you, under its name. */}
      <div className="space-y-2 pl-6 *:last:pb-2 max-md:pl-8">
        {row.skipped ? (
          <p className="text-muted text-xs">
            {included
              ? "Imported anyway, without a grade."
              : SKIP_REASONS[row.skipped]}
          </p>
        ) : null}
        {/* Only for what's going in: "left out" then "it imports anyway"
            said two opposite things about a dropped course. */}
        {unknown && included ? (
          <p className="text-muted text-xs">
            {line.genEds.length > 0
              ? "Not in Testudo's course list anymore. It imports with the GenEds your transcript lists."
              : "Not in Testudo's course list. It imports anyway, and you can add its course info."}
          </p>
        ) : null}
        {included
          ? groups.map((g) => (
              <ChoiceGroup
                key={g}
                row={row}
                group={g}
                name={code ?? title}
                checks={checks}
                onChoose={(c) => onChoose(g, c)}
              />
            ))
          : null}
        {included && line.code === null && line.term === "before" ? (
          <MappingField
            row={row}
            text={mappingText}
            search={search}
            onType={onMap}
          />
        ) : null}
      </div>
    </li>
  );
}

/** A semester as the transcript read it, drawn as the board's card. */
function TermGroup({
  term,
  rows,
  children,
}: {
  term: FourYearTerm;
  rows: readonly TranscriptRow[];
  children: React.ReactNode;
}) {
  const { tags } = useModel();
  const name = fourYearTermLabel(term);
  const credits = rows
    .filter((r) => r.skipped === null)
    .reduce((n, r) => n + r.line.credits, 0);
  return (
    <section
      aria-label={`${name}, from your transcript`}
      className={cn("p-1", DENSE_CARD_SURFACE)}
    >
      <div className="flex h-10 items-center gap-2 px-2 max-md:h-11">
        <h3 className="emph-heading min-w-0 truncate text-base">{name}</h3>
        {term === "before" ? null : <TermTag tag={termTagOf(term, tags)} />}
        <span className="emph-secondary tnum ml-auto shrink-0 text-sm">
          {columnCreditsLabel({ credits, creditsMax: credits })}
        </span>
      </div>
      <ul>{children}</ul>
    </section>
  );
}

/** "21 courses from 4 semesters and Before UMD" */
function importScope(rows: readonly TranscriptRow[]): string {
  const semesters = new Set(
    rows.filter((r) => r.line.term !== "before").map((r) => r.line.term),
  ).size;
  const from = [
    semesters > 0 ? countWords(semesters, "semester", "semesters") : null,
    rows.some((r) => r.line.term === "before") ? "Before UMD" : null,
  ].filter((x) => x !== null);
  const courses = countWords(rows.length, "course", "courses");
  return from.length > 0 ? `${courses} from ${from.join(" and ")}` : courses;
}

/** What we read, by semester: the last step's list of what will be added. */
function ImportCheck() {
  const rows = useTranscriptImport((s) => s.rows);
  const unreadable = useTranscriptImport((s) => s.unreadable);
  const checks = useTranscriptImport((s) => s.checks);
  const mappingText = useTranscriptImport((s) => s.mappingText);
  const search = useSearchRows();
  const terms = [...new Set(rows.map((r) => r.line.term))];
  return (
    <div className="space-y-3">
      {terms.map((term) => {
        const termRows = rows.filter((r) => r.line.term === term);
        return (
          <TermGroup key={term} term={term} rows={termRows}>
            {termRows.map((r) => (
              <Row
                key={r.key}
                row={r}
                checks={checks}
                search={search}
                mappingText={mappingText[r.key] ?? ""}
                onToggle={() => toggleRow(r.key)}
                onChoose={(g, c) => chooseGenEd(r.key, g, c)}
                onMap={(t) => mapRow(r.key, t)}
              />
            ))}
          </TermGroup>
        );
      })}
      {unreadable.length > 0 ? (
        <section aria-label="Lines we couldn't read">
          <h3 className="emph-heading text-sm">
            {unreadable.length === 1
              ? "One line we couldn't read"
              : `${unreadable.length} lines we couldn't read`}
          </h3>
          <p className="text-muted text-xs">
            {unreadable.length === 1
              ? "It's left out. Add it from Search if you need it."
              : "They're left out. Add them from Search if you need them."}
          </p>
          <ul className="space-y-0.5 pt-1">
            {unreadable.map((raw, i) => (
              <li
                // By position: a key made of pasted text could reach a console warning.
                // biome-ignore lint/suspicious/noArrayIndexKey: the list only changes with the paste
                key={i}
                data-private
                className="ident break-words text-muted text-xs"
              >
                {raw}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/**
 * The import toast's second sentence: planned courses that repeat what the
 * transcript says you took, and GenEd placeholders it makes unneeded, both of
 * which Problems removes in one tap. Null when there are neither.
 */
export function afterImportNote(
  doc: FourYearDoc,
  lookup: Parameters<typeof detectFourYearProblems>[0]["lookup"],
  statusOf: Parameters<typeof detectFourYearProblems>[0]["statusOf"],
): string | null {
  const problems = detectFourYearProblems({
    doc,
    lookup,
    statusOf,
    latestTermId: null,
  });
  const termOf = (id: string) => doc.entries.find((e) => e.id === id)?.term;
  const repeats = problems.filter((p) => {
    if (p.kind !== "repeated-course" || p.fix?.kind !== "remove") return false;
    const earlier = p.subjects[1];
    const term = earlier?.kind === "entry" ? termOf(earlier.entryId) : null;
    return term != null && statusOf(term) !== "planned";
  }).length;
  const placeholders = problems.filter(
    (p) => p.kind === "unneeded-placeholder" && p.fix !== null,
  ).length;
  const parts = [
    repeats > 0
      ? repeats === 1
        ? "1 planned course is one you've taken"
        : `${repeats} planned courses are ones you've taken`
      : null,
    placeholders > 0
      ? placeholders === 1
        ? "1 GenEd placeholder isn't needed"
        : `${placeholders} GenEd placeholders aren't needed`
      : null,
  ].filter((s) => s !== null);
  if (parts.length === 0) return null;
  const them = repeats + placeholders === 1 ? "it" : "them";
  return `${parts.join(" and ")}; Problems can remove ${them}`;
}

/**
 * What adding these rows replaces of what the plan has: its done and
 * in-progress semesters, and a later one the transcript shows you registered
 * for. Null when the plan has nothing there.
 */
function replacedByImport(
  doc: FourYearDoc,
  included: readonly TranscriptRow[],
  statusOf: (term: FourYearTerm) => FourYearTermStatus,
): string | null {
  const planned = new Set(
    included.map((r) => r.line.term).filter((t) => statusOf(t) === "planned"),
  );
  const terms = [...new Set(doc.entries.map((e) => e.term))];
  const parts = [
    ...(terms.some((t) => statusOf(t) !== "planned")
      ? ["your done and in-progress semesters"]
      : []),
    ...terms.filter((t) => planned.has(t)).map((t) => fourYearTermLabel(t)),
  ];
  return parts.length > 0 ? listWords(parts) : null;
}

/** The steps, each a section of the page. */
function ImportSteps() {
  const { doc, columns, statusOf } = useModel();
  const nav = usePlanNav();
  const wide = !useIsMobile();
  const text = useTranscriptImport((s) => s.text);
  const parse = useTranscriptImport((s) => s.parse);
  const rows = useTranscriptImport((s) => s.rows);
  const checks = useTranscriptImport((s) => s.checks);
  const busy = useTranscriptImport((s) => s.busy);
  const error = useTranscriptImport((s) => s.error);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (!parse) return;
    const timer = setTimeout(() => {
      track("transcript_parsed", {
        recognized: parse.recognized,
        lines: parse.lines.length,
        choices: pendingChoices(
          transcriptRows(parse).rows,
          EMPTY_TRANSCRIPT_CHECKS,
        ),
        skipped: parse.skipped.length,
      });
    }, PARSED_EVENT_MS);
    return () => clearTimeout(timer);
  }, [parse]);

  const recognized = parse?.recognized === true;
  const included = rows.filter((r) => rowIncluded(r, checks));
  const pending = pendingChoices(rows, checks);
  const replacing = replacedByImport(doc, included, statusOf);

  const client = useQueryClient();
  const run = async () => {
    setImportStatus(true, null);
    // Importing is the moment the plan learns the codes: load their
    // departments for credits and GenEd groups, as the plan itself would.
    const depts = new Set<string>();
    for (const r of included) {
      const code = rowCode(r, checks);
      if (code) depts.add(code.slice(0, 4));
    }
    // And the course list: "Counts as" only a course Testudo lists (the
    // field says so as you type). Both before the doc is read again below.
    const [lookup, listed] = await Promise.all([
      loadCourseLookup(client, [...depts]).catch(() => null),
      loadCourseSearch(client),
    ]);
    // Import was left, or the paste or its ticks changed, while they loaded:
    // what was asked for isn't what's there now.
    const now = useTranscriptImport.getState();
    if (now.parse !== parse || now.checks !== checks)
      return setImportStatus(false, null);
    if (!lookup)
      return setImportStatus(
        false,
        "We couldn't reach terpsicle.com to look up these courses. Check your connection and try again.",
      );
    const current = activeDoc(useFourYear.getState());
    // The terms to replace were worked out for this doc: if another opened
    // while departments loaded, stop rather than replace the wrong ones.
    if (current?.id !== doc.id) return setImportStatus(false, null);
    const known = listed ? new Set(listed.map((r) => r[0])) : null;
    const mappings = Object.fromEntries(
      Object.entries(checks.mappings).filter(
        ([, code]) => known === null || known.has(code),
      ),
    );
    const { entries, grades, notTaken } = buildTranscriptImport(
      rows,
      { ...checks, mappings },
      { lookup, newId: newLocalId },
    );
    const done = importTranscript(
      current,
      {
        replace: importReplaceTerms(columns, statusOf),
        entries,
        grades,
        notTaken,
      },
      (after) => afterImportNote(after, lookup, statusOf),
    );
    if (!done) {
      setImportStatus(
        false,
        "A four-year plan holds up to 150 courses, and this would go past that. Remove some planned courses or leave some lines out, then add again.",
      );
      return;
    }
    resetTranscriptImport();
    // A phone scrolls to the latest semester imported, not Now's (likely
    // empty), so what just arrived is what you see.
    const latest = wide ? null : latestTermOf(entries);
    nav.go(latest ? { tab: undefined, semester: latest } : { tab: undefined });
    showBoard(latest ?? undefined);
  };

  return (
    <>
      <PageSection title="1. Copy your unofficial transcript">
        <p className="text-sm">
          In Testudo, open Unofficial Transcript, select everything on the page
          ({modKey("A")}) and copy it.
        </p>
        {/* The filled action is the step you're on: this one's, until a
            paste reads. */}
        <Button
          variant={recognized ? "outline" : "default"}
          className="w-fit"
          render={<a href={TESTUDO_URL} {...OUTSIDE_TAB} />}
        >
          Open Testudo
          <OutsideArrow />
        </Button>
      </PageSection>
      <PageSection title={<span id={IMPORT_LABEL_ID}>2. Paste it here</span>}>
        <div className="space-y-1">
          <WithTooltip label="Paste the whole Unofficial Transcript page">
            <Textarea
              ref={input}
              id={IMPORT_INPUT_ID}
              aria-labelledby={IMPORT_LABEL_ID}
              data-private
              value={text}
              onChange={(event) => setTranscriptText(event.target.value)}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              rows={recognized ? 3 : 8}
              className="ident block resize-y md:text-xs"
            />
          </WithTooltip>
          {text !== "" ? (
            // No tooltip: it would only repeat the button's words.
            <Button
              variant="ghost"
              size="row"
              onClick={() => {
                setTranscriptText("");
                input.current?.focus();
              }}
              className="ml-auto flex"
            >
              <X aria-hidden="true" />
              Clear the paste
            </Button>
          ) : null}
        </div>
        {parse && !recognized ? (
          <p role="status" className="text-sm">
            That doesn't look like a UMD unofficial transcript. Copy the whole
            page from Testudo's Unofficial Transcript.
          </p>
        ) : null}
      </PageSection>
      {recognized ? (
        <PageSection title="3. Check what will be added">
          <p className="emph-secondary text-sm">
            <span role="status">{importScope(included)}.</span> Untick anything
            you'd rather leave out.
          </p>
          <ImportCheck />
          <div className="space-y-3 pt-1">
            {error ? <InlineError message={error} className="py-0" /> : null}
            {/* What adding does, right over the button that does it. */}
            {replacing ? (
              <p className="text-muted text-xs">
                This replaces {replacing}. Courses you added yourself stay
                unless the transcript has them or says you didn't finish them,
                and other planned semesters stay as they are.
              </p>
            ) : null}
            {/* While Testudo's "or"s wait for a pick, the button's job is to
                take you to them: a disabled one said only that it couldn't. */}
            {pending > 0 ? (
              <WithTooltip label='Testudo says "or" for these: pick which GenEd each counts for. Goes to the first one.'>
                <Button onClick={showUnpicked}>
                  Pick a GenEd for {countWords(pending, "course", "courses")}
                </Button>
              </WithTooltip>
            ) : included.length === 0 ? (
              <p className="text-sm">
                Nothing's ticked, so there's nothing to add.
              </p>
            ) : (
              <WithTooltip label="Add these to your four-year plan. Undo takes it back.">
                <Button disabled={busy} onClick={() => void run()}>
                  Add {countWords(included.length, "course", "courses")}
                </Button>
              </WithTooltip>
            )}
          </div>
        </PageSection>
      ) : null}
    </>
  );
}

/**
 * Scrolls to the first course still waiting for a GenEd pick, in the list
 * beside the paste or under it, and puts focus on its choices.
 */
function showUnpicked(): void {
  const first = document.querySelector<HTMLElement>("[data-unpicked]");
  if (!first) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  first.scrollIntoView({
    block: "center",
    behavior: reduce ? "instant" : "smooth",
  });
  first.querySelector<HTMLElement>("button, [role=radio]")?.focus({
    preventScroll: true,
  });
}

/** Import, on its route (`/plan/import`): a reading page, drawn in the workbench's place. */
export function ImportView() {
  const { doc } = useModel();
  return (
    <>
      <PageHeader
        title="Import your transcript"
        status="Your transcript stays in this browser. Only the courses you add are saved."
        back={{ label: doc.name, to: "/plan" }}
      />
      <ImportSteps />
    </>
  );
}
