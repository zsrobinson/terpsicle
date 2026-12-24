import {
  nextLikelyTerm,
  type OfferingPattern,
  offeredLikelihood,
  offeringRecord,
  offeringWords,
} from "../history/offering-pattern";
import {
  type CourseCode,
  type Message,
  SEVERITY_ORDER,
  type TermId,
} from "../schema";
import {
  FOUR_YEAR_PROBLEM_SEVERITY,
  type FourYearCourseEntry,
  type FourYearCreditEntry,
  type FourYearDoc,
  type FourYearEntry,
  type FourYearFix,
  type FourYearProblem,
  type FourYearProblemKind,
  type FourYearSubject,
  type FourYearWildcardEntry,
} from "../schema/four-year";
import {
  countsAsCode,
  detailsFromCourse,
  type FourYearCourses,
  honorsBase,
  isRepeatable,
  isUnknownCourse,
  sameCourseKey,
} from "./course-lookup";
import {
  columnSummary,
  creditsKnown,
  earnedNothing,
  FULL_TIME_CREDITS,
  tooLowForWriting,
} from "./credits";
import { displayTitle } from "./display-title";
import { allocateGenEds, genEdRequirementOf } from "./gen-ed";
import type { CourseOffering, FourYearOfferings } from "./offerings";
import {
  concurrentCodes,
  firstSemesterMeetingPrereqs,
  meetsGroup,
  orHigherCodes,
  unmetPrereqGroups,
} from "./prereqs";
import { moveEntry, removeEntry, setEntryDetails } from "./reducer";
import type { StatusOf } from "./status";
import {
  compareFourYearTerms,
  entriesInTerm,
  fourYearColumns,
  fourYearTermLabel,
  isSemester,
  nextSemester,
  previousSemester,
} from "./terms";

// Plan's problems (docs/V3.md §2.8): information, never a block. A fix is
// offered only when applying it creates no new problem, the scheduler's rule.

export type FourYearProblemsInput = {
  readonly doc: FourYearDoc;
  readonly lookup: FourYearCourses;
  readonly statusOf: StatusOf;
  /** The newest term Testudo lists, for `not-offered-lately`; null skips that check. */
  readonly latestTermId: TermId | null;
  /** Each course's offering pattern, for `unlikely-term`; null (or left out) skips it. */
  readonly offerings?: FourYearOfferings | null;
};

/** How many recent fall and spring semesters `not-offered-lately` looks back. */
export const RECENT_SEMESTERS = 4;

const text = (t: string) => ({ kind: "text", text: t }) as const;
const course = (courseCode: CourseCode) =>
  ({ kind: "course", courseCode }) as const;

function subjectId(s: FourYearSubject): string {
  return s.kind === "entry" ? s.entryId : s.term;
}

function problem(
  kind: FourYearProblemKind,
  subjects: [FourYearSubject, ...FourYearSubject[]],
  title: Message,
  detail: Message,
  fix: FourYearFix | null = null,
): FourYearProblem {
  return {
    id: `${kind}:${subjects.map(subjectId).join(":")}`,
    severity: FOUR_YEAR_PROBLEM_SEVERITY[kind],
    kind,
    subjects,
    title,
    detail,
    fix,
  };
}

/** "CMSC131 or CMSC133", with each code as a course part. */
function alternatives(
  group: readonly CourseCode[],
  orHigher: ReadonlySet<CourseCode>,
): Message {
  return group.flatMap((code, i) => [
    ...(i === 0 ? [] : [text(" or ")]),
    course(code),
    ...(orHigher.has(code) ? [text(" or higher")] : []),
  ]);
}

function testudoSays(sentence: string | null): Message {
  return sentence ? [text(`Testudo says: ${sentence}`)] : [];
}

function prereqProblems(
  { doc, lookup, statusOf }: FourYearProblemsInput,
  entry: FourYearCourseEntry,
): FourYearProblem[] {
  // History can't be fixed, and AP and transfer credit has no order to check.
  if (entry.term === "before" || statusOf(entry.term) === "done") return [];
  const unmet = unmetPrereqGroups(doc, entry, lookup);
  const first = unmet[0];
  if (!first) return [];
  const sentence = lookup.courses.get(entry.code)?.prerequisite ?? null;
  const orHigher = orHigherCodes(sentence);
  const later = doc.entries.flatMap((e) => {
    const code = e.id === entry.id ? null : countsAsCode(lookup, e);
    return code !== null &&
      meetsGroup(code, first, lookup, orHigher) &&
      compareFourYearTerms(e.term, entry.term) >= 0
      ? [{ term: e.term, code }]
      : [];
  })[0];
  let title: Message;
  if (unmet.length === 1 && later)
    title = [
      course(entry.code),
      text(
        later.term === entry.term
          ? " is in the same semester as "
          : " is before ",
      ),
      course(later.code),
    ];
  else {
    const needs: Message = unmet.flatMap((group, i) => [
      ...(i === 0
        ? []
        : [text(unmet.some((g) => g.length > 1) ? ", and " : " and ")]),
      ...alternatives(group, orHigher),
    ]);
    // Testudo's "or be concurrently enrolled in": the same semester
    // works as well, and "first" alone would say it doesn't.
    const together = concurrentCodes(sentence);
    const alongside = unmet.every((g) => g.every((c) => together.has(c)));
    title = [
      course(entry.code),
      text(" needs "),
      ...needs,
      text(alongside ? " first, or in the same semester" : " first"),
    ];
  }
  const target = firstSemesterMeetingPrereqs(doc, entry, lookup);
  const fix: FourYearFix | null =
    target && target !== entry.term
      ? {
          kind: "move",
          entryId: entry.id,
          term: target,
          label: `Move ${entry.code} to ${fourYearTermLabel(target)}`,
        }
      : null;
  return [
    problem(
      "prereq-order",
      [{ kind: "entry", entryId: entry.id }],
      title,
      testudoSays(sentence),
      fix,
    ),
  ];
}

function lightSemesterProblems({
  doc,
  lookup,
  statusOf,
}: FourYearProblemsInput): FourYearProblem[] {
  const out: FourYearProblem[] = [];
  for (const term of fourYearColumns(doc)) {
    if (!isSemester(term) || statusOf(term) !== "planned") continue;
    // A course whose department hasn't loaded counts nothing yet, which would
    // call a full semester light.
    if (!creditsKnown(entriesInTerm(doc, term), lookup)) continue;
    const { credits, creditsMax } = columnSummary(doc, term, lookup);
    if (credits <= 0 || credits >= FULL_TIME_CREDITS) continue;
    // A variable-credit course with none picked: the range, as the column says.
    const amount =
      creditsMax > credits
        ? `${credits}–${creditsMax} credits`
        : `${credits} ${credits === 1 ? "credit" : "credits"}`;
    out.push(
      problem(
        "light-semester",
        [{ kind: "term", term }],
        [text(`${fourYearTermLabel(term)} has ${amount}.`)],
        [text(`Full time is ${FULL_TIME_CREDITS}.`)],
      ),
    );
  }
  return out;
}

function repeatedProblems({
  doc,
  lookup,
  statusOf,
}: FourYearProblemsInput): FourYearProblem[] {
  const out: FourYearProblem[] = [];
  const firstSeen = new Map<CourseCode, FourYearEntry>();
  for (const entry of doc.entries) {
    // Credit that counts as a course repeats it like the course would.
    const code = countsAsCode(lookup, entry);
    if (code === null) continue;
    const info = lookup.courses.get(code);
    if (info && isRepeatable(info)) continue;
    const key = sameCourseKey(lookup, code);
    const earlier = firstSeen.get(key);
    // Retaking a course that earned nothing, or Academic Writing after a D,
    // is the point of a retake.
    if (
      !earlier ||
      earnedNothing(doc, earlier) ||
      tooLowForWriting(doc, earlier, lookup, statusOf)
    ) {
      firstSeen.set(key, entry);
      continue;
    }
    const fix: FourYearFix | null =
      statusOf(entry.term) === "done"
        ? null
        : { kind: "remove", entryId: entry.id, label: "Remove the later one" };
    const before = countsAsCode(lookup, earlier);
    out.push(
      problem(
        "repeated-course",
        [
          { kind: "entry", entryId: entry.id },
          { kind: "entry", entryId: earlier.id },
        ],
        // Another version (CMSC250H) or a cross-listing: name both.
        before !== null && before !== code
          ? [
              course(before),
              text(" and "),
              course(code),
              text(" are one course"),
            ]
          : [
              course(code),
              text(
                earlier.term === entry.term
                  ? ` is in ${fourYearTermLabel(entry.term)} twice`
                  : ` is in ${fourYearTermLabel(earlier.term)} and ${fourYearTermLabel(entry.term)}`,
              ),
            ],
        [
          text(
            "It counts once toward your credits. Testudo doesn't list it as repeatable.",
          ),
        ],
        fix,
      ),
    );
  }
  return out;
}

/**
 * A GenEd placeholder still planned for a category that courses you've
 * finished or are taking already meet: after an import, a sample plan's
 * "Any DSHU course" can be one you no longer need. Counted the way the
 * Progress panel counts GenEds, from Testudo's codes, never the planned courses.
 */
function unneededPlaceholderProblems({
  doc,
  lookup,
  statusOf,
}: FourYearProblemsInput): FourYearProblem[] {
  const placeholders = doc.entries.filter(
    (e): e is FourYearWildcardEntry =>
      e.kind === "wildcard" &&
      e.wildcard.kind === "gen-ed" &&
      statusOf(e.term) === "planned",
  );
  if (placeholders.length === 0) return [];
  const taken = doc.entries.filter(
    (e) => e.kind !== "wildcard" && statusOf(e.term) !== "planned",
  );
  const { progress } = allocateGenEds(
    { entries: taken, grades: doc.grades },
    lookup,
    statusOf,
  );
  const met = new Set(
    progress.filter((p) => p.short === 0).map((p) => p.requirement.id),
  );
  const out: FourYearProblem[] = [];
  for (const entry of placeholders) {
    if (entry.wildcard.kind !== "gen-ed") continue;
    const requirement = genEdRequirementOf(entry.wildcard.code);
    if (!requirement || !met.has(requirement.id)) continue;
    out.push(
      problem(
        "unneeded-placeholder",
        [{ kind: "entry", entryId: entry.id }],
        [
          text(
            `${fourYearTermLabel(entry.term)}'s ${entry.wildcard.code} placeholder isn't needed`,
          ),
        ],
        [
          text(
            `Courses you've taken or are taking already cover ${requirement.label}, by Testudo's GenEd codes. The degree audit is the official check.`,
          ),
        ],
        {
          kind: "remove",
          entryId: entry.id,
          label: "Remove the placeholder",
        },
      ),
    );
  }
  return out;
}

function unknownProblem(
  lookup: FourYearCourses,
  entry: FourYearCourseEntry,
): FourYearProblem {
  const base = honorsBase(lookup, entry.code);
  if (base)
    return problem(
      "unknown-course",
      [{ kind: "entry", entryId: entry.id }],
      [course(entry.code), text(" isn't in Testudo")],
      [
        text("Testudo doesn't list it anymore, but it lists "),
        course(base.code),
        text(
          `, ${base.title}. Count it as that for its GenEds and prerequisites.`,
        ),
      ],
      {
        kind: "details",
        code: entry.code,
        details: detailsFromCourse(base),
        credits: entry.credits ?? base.credits.min,
        label: `Count it as ${base.code}`,
      },
    );
  // From the student's own transcript, the code is right and its credits
  // came with it: Testudo has just stopped listing it.
  const imported = entry.source === "transcript" && entry.credits !== null;
  return problem(
    "unknown-course",
    [{ kind: "entry", entryId: entry.id }],
    [course(entry.code), text(" isn't in Testudo")],
    [
      text(
        imported
          ? "Testudo doesn't list it anymore. Its credits count; add its course info so its GenEds do too, and say what it counts as."
          : "Check the code. If it's an older course Testudo doesn't list anymore, add its course info so its credits and GenEds count, and say what it counts as.",
      ),
    ],
  );
}

/**
 * Transfer or AP credit Testudo gave as a department's level ("CHEM1XX")
 * rather than a course: it meets no prerequisite until the person says which
 * course it counts as. Saying (a course, or none) answers it.
 */
function unmatchedCreditProblem(entry: FourYearCreditEntry): FourYearProblem[] {
  const pattern = entry.equivalentPattern;
  if (!pattern || entry.countsAs !== undefined) return [];
  const dept = pattern.slice(0, 4);
  const digit = pattern.charAt(4);
  const kind = /\d/.test(digit) ? `${digit}00-level ${dept}` : dept;
  return [
    problem(
      "unmatched-credit",
      [{ kind: "entry", entryId: entry.id }],
      [text(`${displayTitle(entry.title)} came in as ${pattern}`)],
      [
        text(
          `Testudo counts it as a ${kind} course without naming one, so it meets no prerequisites. If your degree audit names the course, say which.`,
        ),
      ],
    ),
  ];
}

/** The last `RECENT_SEMESTERS` fall and spring semesters up to `latest`. */
export function recentSemesters(latest: TermId): TermId[] {
  const out: TermId[] = [];
  let term = isSemester(latest) ? latest : previousSemester(latest);
  while (out.length < RECENT_SEMESTERS) {
    out.push(term);
    term = previousSemester(term);
  }
  return out;
}

function notOfferedProblem(
  { offerings, statusOf, latestTermId }: FourYearProblemsInput,
  entry: FourYearCourseEntry,
): FourYearProblem[] {
  if (latestTermId === null || statusOf(entry.term) !== "planned") return [];
  // The whole record, the history's with it: the course index alone goes back
  // only a term or two, too few to say this from.
  const offered = offerings?.courses.get(entry.code)?.offered;
  if (!offerings || !offered || offered.size === 0) return [];
  const recent = recentSemesters(latestTermId);
  if (recent.some((t) => offered.has(t))) return [];
  const last = [...offered].reduce((a, b) => (b > a ? b : a));
  // A term Testudo lists may not have started, so it isn't "last offered".
  if (offerings.listed.has(last))
    return [
      problem(
        "not-offered-lately",
        [{ kind: "entry", entryId: entry.id }],
        [course(entry.code), text(" hasn't run lately in a fall or spring")],
        [
          text(
            `Testudo lists it for ${fourYearTermLabel(last)}, but not in the last ${RECENT_SEMESTERS} fall and spring semesters.`,
          ),
        ],
      ),
    ];
  return [
    problem(
      "not-offered-lately",
      [{ kind: "entry", entryId: entry.id }],
      [
        course(entry.code),
        text(` was last offered ${fourYearTermLabel(last)}`),
      ],
      [
        text(
          `Testudo hasn't listed it in the last ${RECENT_SEMESTERS} fall and spring semesters.`,
        ),
      ],
    ),
  ];
}

/** " It's usually fall only.": the pattern as a sentence, or "" when it has no season. */
function patternSentence(pattern: OfferingPattern): string {
  const words = offeringWords(pattern)?.toLowerCase();
  if (!words) return "";
  if (pattern.kind === "once-a-year") return ` It's usually ${words}.`;
  if (pattern.kind === "alternate-years" || pattern.kind === "leans")
    return ` It runs ${words}.`;
  if (pattern.kind === "irregular" && pattern.lean)
    return ` It's mostly offered in the ${pattern.lean}.`;
  return "";
}

/**
 * The nearest later semester of the plan it's offered or likely in, while
 * that's still to come: where `unlikely-term`'s Move puts it.
 */
function likelySemester(
  { doc, statusOf, offerings }: FourYearProblemsInput,
  offering: CourseOffering,
  after: TermId,
): TermId | null {
  if (!offerings) return null;
  const columns = new Set(fourYearColumns(doc));
  for (
    let term = nextSemester(after);
    columns.has(term);
    term = nextSemester(term)
  ) {
    if (statusOf(term) !== "planned") continue;
    const answer = offeredLikelihood(
      offering.summary,
      term,
      offerings.listed,
      offering.offered,
    );
    if (answer === "yes" || answer === "likely") return term;
  }
  return null;
}

/**
 * A planned course in a semester it's unlikely to run in: a term Testudo
 * lists without it, or, for a term it doesn't list yet, a once-a-year or
 * alternate-year course out of its season or year. Information: a pattern
 * isn't a promise.
 */
function unlikelyTermProblem(
  input: FourYearProblemsInput,
  entry: FourYearCourseEntry,
): FourYearProblem[] {
  const { offerings, statusOf } = input;
  const term = entry.term;
  if (!offerings || !isSemester(term)) return [];
  // The semester in progress: Testudo's own list for it is a fact, so a
  // course you added that it doesn't have is said ("isn't offered in Fall
  // 2026"); a pattern isn't, and a course from your transcript is.
  const status = statusOf(term);
  const nowAndTyped = status === "in-progress" && entry.source !== "transcript";
  if (status !== "planned" && !nowAndTyped) return [];
  const offering = offerings.courses.get(entry.code);
  if (!offering) return [];
  const { summary } = offering;
  const answer = offeredLikelihood(
    summary,
    term,
    offerings.listed,
    offering.offered,
  );
  if (answer !== "no" && (answer !== "unlikely" || status !== "planned"))
    return [];
  const target = likelySemester(input, offering, term);
  const fix: FourYearFix | null = target
    ? {
        kind: "move",
        entryId: entry.id,
        term: target,
        label: `Move ${entry.code} to ${fourYearTermLabel(target)}`,
      }
    : null;
  const subject: [FourYearSubject] = [{ kind: "entry", entryId: entry.id }];
  const termName = fourYearTermLabel(term);
  const say = (title: string, detail: string) => [
    problem(
      "unlikely-term",
      subject,
      [course(entry.code), text(title)],
      [text(detail)],
      fix,
    ),
  ];
  if (answer === "no")
    return say(
      ` isn't offered in ${termName}`,
      `Testudo lists ${termName} without it.${patternSentence(summary.pattern)}`,
    );
  const { pattern } = summary;
  // A term Testudo lists may not have started: "last offered Spring 2027"
  // in December says it already ran.
  const last = summary.lastOffered
    ? offerings.listed.has(summary.lastOffered)
      ? `Testudo lists it for ${fourYearTermLabel(summary.lastOffered)}.`
      : `Last offered ${fourYearTermLabel(summary.lastOffered)}.`
    : "";
  // A pattern is our reading of the record, not Testudo's word: said so.
  const estimate = "An estimate from past semesters, not a promise.";
  if (pattern.kind === "once-a-year")
    return say(
      ` is usually ${pattern.season} only`,
      `${offeringRecord(summary) ?? ""} ${last} ${estimate}`.trim(),
    );
  if (pattern.kind === "alternate-years") {
    const next = nextLikelyTerm(summary, term);
    const inSeason = term.endsWith(pattern.season === "fall" ? "08" : "01");
    const likely = next
      ? ` ${fourYearTermLabel(next)} is likely${inSeason ? `; ${termName} isn't` : ""}.`
      : "";
    return say(
      ` runs every other ${pattern.season}`,
      `${last}${likely} ${estimate}`.trim(),
    );
  }
  return [];
}

/** Every problem, before fixes are checked. */
function rawProblems(input: FourYearProblemsInput): FourYearProblem[] {
  const out: FourYearProblem[] = [];
  for (const entry of input.doc.entries) {
    if (entry.kind === "credit") out.push(...unmatchedCreditProblem(entry));
    if (entry.kind !== "course") continue;
    if (isUnknownCourse(input.lookup, entry.code)) {
      // Details answer it: the person has said what the course was.
      if (!entry.details) out.push(unknownProblem(input.lookup, entry));
      continue;
    }
    const lately = notOfferedProblem(input, entry);
    out.push(
      ...prereqProblems(input, entry),
      ...lately,
      // Not offered lately says more than a season would.
      ...(lately.length > 0 ? [] : unlikelyTermProblem(input, entry)),
    );
  }
  out.push(
    ...repeatedProblems(input),
    ...unneededPlaceholderProblems(input),
    ...lightSemesterProblems(input),
  );
  return out;
}

/** The doc with a fix applied: what "Move", "Remove" and "Count it as" would do. */
export function applyFourYearFix(
  doc: FourYearDoc,
  fix: FourYearFix,
): FourYearDoc {
  if (fix.kind === "move") return moveEntry(doc, fix.entryId, fix.term);
  if (fix.kind === "remove") return removeEntry(doc, fix.entryId);
  return setEntryDetails(doc, fix.code, fix.details, fix.credits);
}

/**
 * The doc's problems, warnings first and then in plan order. A fix stays
 * only when applying it adds no problem that wasn't there before.
 */
export function detectFourYearProblems(
  input: FourYearProblemsInput,
): FourYearProblem[] {
  const raw = rawProblems(input);
  const before = new Set(raw.map((p) => p.id));
  const checked = raw.map((p) => {
    if (!p.fix) return p;
    const after = rawProblems({
      ...input,
      doc: applyFourYearFix(input.doc, p.fix),
    });
    // Taking a course out of a semester can leave it under full time; that
    // note is information, and it shows once the fix is made. Holding the
    // fix back for it kept "Remove the later one" from every duplicate in
    // a full semester.
    const adds = after.some(
      (q) => !before.has(q.id) && q.kind !== "light-semester",
    );
    return adds ? { ...p, fix: null } : p;
  });
  const rank = (p: FourYearProblem) => SEVERITY_ORDER.indexOf(p.severity);
  return checked
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map(({ p }) => p);
}
