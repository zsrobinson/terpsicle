import { Window } from "happy-dom";

// An independent reading of Testudo's Schedule of Classes for the drift check
// and accuracy audits (docs/ACCURACY.md). It deliberately shares nothing with
// src/ingest/soc: that parser streams the markup through htmlparser2 with its
// own state machine, while this builds the page the way a browser does
// (happy-dom's HTML5 tree builder) and reads it with CSS selectors. A bug in
// either shows up as a disagreement instead of agreeing with itself.
//
// Values stay as Testudo prints them (whitespace collapsed); turning them
// into minutes, day sets or credit numbers happens in compare.ts.

export interface TestudoRow {
  days: string;
  start: string;
  end: string;
  building: string;
  room: string;
  /** "Discussion", "Lab", "" (lecture), …. */
  type: string;
  /** The async row: "Class time/details on ELMS". */
  elms: boolean;
  /** Any other message in place of a time ("Contact department or instructor for details."). */
  message: string;
}

export interface TestudoSection {
  code: string;
  /** "f2f", "blended", "online", or "" when the section has no delivery class. */
  delivery: string;
  instructors: string[];
  open: number | null;
  total: number | null;
  waitlist: number | null;
  holdfile: number | null;
  rows: TestudoRow[];
  /** Non-standard dates, as printed ("January 4, 2027"); "" when none. */
  startDate: string;
  endDate: string;
  /** Each `.section-text` block. */
  texts: string[];
  /** Marked with the course footnote's asterisk. */
  footnote: boolean;
}

export interface TestudoLabeledText {
  /** "Prerequisite", "Restriction", … ("" for an unlabeled paragraph). */
  label: string;
  text: string;
}

export interface TestudoCourse {
  code: string;
  title: string;
  minCredits: string;
  /** "" unless the course has variable credits. */
  maxCredits: string;
  /** The GenEd line after its label: "DSHS, DVUP" or "DSNL (if taken with GEOL110) or DSNS". */
  genEds: string;
  /** Each labeled piece of the approved course texts. */
  approved: TestudoLabeledText[];
  /** The free-text course notes (`.course-text`), each block's text. */
  courseTexts: string[];
  contactDepartment: boolean;
  /** "Reg, P-F, Aud". */
  grading: string;
  /** "Perm Req", without the parentheses; "" when none. */
  permission: string;
}

export interface TestudoDepartmentPage {
  /** "12/05/2026 at 01:30 PM", or "" when the page shows no stamp. */
  seatsAsOf: string;
  courses: TestudoCourse[];
}

export interface TestudoCourseSections {
  course: string;
  /** The course-level footnote text that `footnote` sections refer to. */
  footnote: string;
  sections: TestudoSection[];
}

type El = ReturnType<Document["querySelector"]> & {};

/**
 * Runs `read` over the page in a window of its own, closed afterwards: one
 * shared window keeps every document it ever parsed.
 */
function withPage<T>(html: string, read: (doc: Document) => T): T {
  const window = new Window({
    settings: { disableJavaScriptEvaluation: true },
  });
  try {
    // Testudo closes some links with `</A</div>`, which a browser reads as
    // the link's end; happy-dom would print the "</A" as text.
    const fixed = html.replace(/<\/([a-zA-Z][a-zA-Z0-9]*)<\//g, "</$1></");
    const doc = new window.DOMParser().parseFromString(fixed, "text/html");
    return read(doc as unknown as Document);
  } finally {
    void window.happyDOM.close();
  }
}

/** Collapses whitespace the way a browser renders it. */
export function clean(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function textOf(root: El | Document, selector: string): string {
  return clean(root.querySelector(selector)?.textContent);
}

function count(root: El, selector: string): number | null {
  const text = textOf(root, selector);
  return /^-?\d+$/.test(text) ? Number(text) : null;
}

export function readDepartmentPage(html: string): TestudoDepartmentPage {
  return withPage(html, readDepartmentDoc);
}

function readDepartmentDoc(doc: Document): TestudoDepartmentPage {
  const stamp = textOf(doc, "#seats-update-time");
  const seatsAsOf = clean(/as of\s*(.*)$/i.exec(stamp)?.[1]);
  const courses: TestudoCourse[] = [];
  for (const el of doc.querySelectorAll("div.course[id]")) {
    courses.push(readCourse(el));
  }
  return { seatsAsOf, courses };
}

function readCourse(el: El): TestudoCourse {
  const genEdGroup = el.querySelector(".gen-ed-codes-group");
  let genEds = "";
  if (genEdGroup) {
    // "GenEd: DSHS, DVUP": everything after the label's colon.
    genEds = clean(genEdGroup.textContent).replace(/^GenEd\s*:\s*/i, "");
  }
  const approved: TestudoLabeledText[] = [];
  for (const block of el.querySelectorAll(".approved-course-text")) {
    approved.push(...labeledPieces(block));
  }
  const courseTexts = [...el.querySelectorAll(".course-text")]
    .map((b) => clean(b.textContent))
    .filter(Boolean);
  return {
    code: el.id,
    title: textOf(el, ".course-title"),
    minCredits: textOf(el, ".course-min-credits"),
    maxCredits: textOf(el, ".course-max-credits"),
    genEds,
    approved,
    courseTexts,
    contactDepartment:
      el.querySelector(".individual-instruction-message") !== null,
    grading: textOf(el, ".grading-method"),
    permission: textOf(el, ".perm-req-message").replace(/^\(|\)$/g, ""),
  };
}

/**
 * Splits a block at its `<strong>` labels: "<strong>Prerequisite:</strong>
 * MATH140." → {label: "Prerequisite", text: "MATH140."}. Text before the first
 * label is unlabeled.
 */
function labeledPieces(block: El): TestudoLabeledText[] {
  const pieces: TestudoLabeledText[] = [];
  let label = "";
  let text = "";
  const flush = () => {
    const t = clean(text);
    if (label || t) pieces.push({ label, text: t });
    text = "";
  };
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 1 && (child as Element).tagName === "STRONG") {
        flush();
        label = clean(child.textContent).replace(/:$/, "").trim();
        continue;
      }
      if (child.nodeType === 3) {
        text += child.textContent ?? "";
        continue;
      }
      if (child.nodeType === 1) {
        // Block-level children separate their words.
        text += " ";
        walk(child);
        text += " ";
      }
    }
  };
  walk(block as unknown as Node);
  flush();
  return pieces;
}

export function readSectionsPage(html: string): TestudoCourseSections[] {
  return withPage(html, readSectionsDoc);
}

function readSectionsDoc(doc: Document): TestudoCourseSections[] {
  const out: TestudoCourseSections[] = [];
  for (const container of doc.querySelectorAll("div.course-sections")) {
    const sections: TestudoSection[] = [];
    for (const el of container.querySelectorAll("div.section")) {
      sections.push(readSection(el));
    }
    out.push({
      course: container.id,
      footnote: textOf(container, ".footnote-message"),
      sections,
    });
  }
  return out;
}

function readSection(el: El): TestudoSection {
  const delivery =
    [...el.classList]
      .find((c) => c.startsWith("delivery-"))
      ?.slice("delivery-".length) ?? "";
  let waitlist: number | null = null;
  let holdfile: number | null = null;
  for (const span of el.querySelectorAll(".waitlist")) {
    const labels = [...span.querySelectorAll(".seats-info-label")];
    const counts = [...span.querySelectorAll(".waitlist-count")];
    for (const [i, c] of counts.entries()) {
      const label = clean(labels[i]?.textContent).toLowerCase();
      const n = /^-?\d+$/.test(clean(c.textContent))
        ? Number(clean(c.textContent))
        : null;
      if (label.startsWith("holdfile")) holdfile = n;
      else waitlist = n;
    }
  }
  const rows: TestudoRow[] = [];
  for (const row of el.querySelectorAll(".class-days-container > .row")) {
    rows.push({
      days: textOf(row, ".section-days"),
      start: textOf(row, ".class-start-time"),
      end: textOf(row, ".class-end-time"),
      building: textOf(row, ".building-code"),
      room: textOf(row, ".class-room"),
      type: textOf(row, ".class-type"),
      elms: row.querySelector(".elms-class-message") !== null,
      message: textOf(row, ".class-message"),
    });
  }
  return {
    code: textOf(el, ".section-id"),
    delivery,
    instructors: [...el.querySelectorAll(".section-instructor")]
      .map((i) => clean(i.textContent))
      .filter(Boolean),
    open: count(el, ".open-seats-count"),
    total: count(el, ".total-seats-count"),
    waitlist,
    holdfile,
    rows,
    startDate: textOf(el, ".section-start-date"),
    endDate: textOf(el, ".section-end-date"),
    texts: [...el.querySelectorAll(".section-text")]
      .map((t) => clean(t.textContent))
      .filter(Boolean),
    footnote: el.querySelector(".footnote-marker") !== null,
  };
}

/** The term dropdown on `/soc/`: id and label. */
export function readTerms(html: string): { id: string; name: string }[] {
  return withPage(html, (doc) =>
    [...doc.querySelectorAll("#term-id-input option")].map((o) => ({
      id: clean(o.getAttribute("value")),
      name: clean(o.textContent),
    })),
  );
}

/** A term's department list on `/soc/{term}`. */
export function readDepartments(html: string): string[] {
  return withPage(html, (doc) =>
    [...doc.querySelectorAll(".course-prefix .prefix-abbrev")]
      .map((e) => clean(e.textContent))
      .filter(Boolean),
  );
}
