import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { termLabel } from "~/core/catalog/terms";
import { LENGTH_LIMITS } from "~/core/moderation";
import {
  reviewProblemWords,
  reviewTermChoices,
  stageZeroProblems,
  writeResultWords,
} from "~/core/reviews";
import {
  type CourseCode,
  type InstructorId,
  instructorNameKey,
  type MyReview,
  REVIEW_GRADES,
  type ReviewGrade,
  ReviewGradeSchema,
  type ReviewProblem,
  type ReviewWriteResult,
  type TermId,
} from "~/core/schema";
import { newYorkClock } from "~/core/todo/list";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { Textarea } from "~/ui/input";
import { RatingInput } from "~/ui/rating-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/ui/select";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { FormStatus } from "./form-status";
import { useSignedIn } from "./level";
import { ReviewsPopup } from "./popup";
import { useMine } from "./reviews-section";
import { useReviews } from "./reviews-store";
import { SignInHere } from "./sign-in-prompt";
import { useDemo, useReviewsRoutes } from "./site";
import { useUnsentReview } from "./unsent";

// The review form (V2 §7.4), in a popup over the page you're reading: who
// taught you or which course, where the page leaves one open; stars, when
// you took it, your grade (optional) and your words. Stage 0 runs here
// first, so a link or a phone number comes back at once with the specific
// fix; then the server checks it (a few seconds: "Checking…"). A second
// review of the same class edits the first.

/** Someone a review could be of. */
export interface Reviewee {
  /** Null for an instructor PlanetTerp doesn't know: the server mints one. */
  id: InstructorId | null;
  /** The name as Testudo (or PlanetTerp) prints it. */
  name: string;
  /** Muted words after it in the list: "Spring 2027". */
  note?: string;
}

/** What a page's review form is for: one side is settled, the other asked. */
export interface ReviewSubject {
  instructors: readonly Reviewee[];
  courses: readonly CourseCode[];
  /** Already answered: the only choice, or what your plans say you took. */
  instructor: string | null;
  course: CourseCode | null;
  /** When your plans say you took it: "When you took it" starts there. */
  termId?: TermId | null;
}

const NOT_SAID = "not-said";

const GRADE_OPTIONS = REVIEW_GRADES.map((g) => ({ value: g, label: g }));

export type ReviewFormFailure =
  | { kind: "problems"; problems: ReviewProblem[] }
  | { kind: "words"; words: string };

/** What the form gathers, once it's whole. */
export interface ReviewFields {
  rating: number;
  termId: TermId | null;
  grade: ReviewGrade | null;
  body: string;
}

/** What's typed and picked so far, kept while the form is closed (./unsent). */
export type ReviewDraft = Partial<ReviewFields> & {
  /** Who and what you picked it to be about, where the form asks. */
  who?: string | null;
  course?: CourseCode | null;
};

/** A failure as one line, where the form isn't there to show it. */
const failureWords = (failure: ReviewFormFailure): string | undefined =>
  failure.kind === "words"
    ? failure.words
    : failure.problems.map((p) => reviewProblemWords(p.code)).join(" ");

/** Whether an edit still says what the review did: nothing to keep. */
const sameWords = (draft: ReviewDraft, written: ReviewFields) =>
  draft.rating === written.rating &&
  (draft.termId ?? null) === written.termId &&
  (draft.grade ?? null) === written.grade &&
  draft.body === written.body;

/**
 * Writes a review through the server, or edits the one you have: `editing`
 * when you asked to, or when what you pick turns out to be a class you've
 * reviewed.
 */
export function Composer({
  subject,
  editing = null,
  draft,
  onDraft,
  onClose,
}: {
  subject: ReviewSubject;
  /** Your live review: the form changes it, and asks nothing. */
  editing?: MyReview | null;
  draft: ReviewDraft | null;
  /** What's typed so far; null once it's sent. */
  onDraft: (draft: ReviewDraft | null) => void;
  onClose: () => void;
}) {
  const demo = useDemo() !== null;
  const signedIn = useSignedIn();
  const mine = useMine();
  const submit = useReviews((s) => s.submit);
  const edit = useReviews((s) => s.edit);
  // The only choice there is goes without asking.
  const [name, setName] = useState(
    // What you picked wins over what your plans say.
    draft?.who ?? subject.instructor ?? only(subject.instructors)?.name ?? null,
  );
  const [course, setCourse] = useState(
    draft?.course ?? subject.course ?? only(subject.courses) ?? null,
  );
  const existing =
    editing ??
    mine.find(
      (r) =>
        r.status !== "rejected" &&
        r.course === course &&
        name !== null &&
        instructorNameKey(r.reviewedName) === instructorNameKey(name),
    ) ??
    null;
  const [unsentEdit, keepUnsentEdit] = useUnsentReview(
    `edit\n${existing?.id ?? ""}`,
  );
  const editingPublished = existing?.status === "published";
  useEffect(() => {
    if (!demo) track("review_form_opened", {});
  }, [demo]);

  // Closed while it's sending, a toast says why it didn't; the words are kept.
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const send = async (
    fields: ReviewFields,
  ): Promise<ReviewFormFailure | null> => {
    let result: ReviewWriteResult;
    try {
      if (existing) result = await edit({ reviewId: existing.id, ...fields });
      else {
        if (name === null || course === null) return null;
        const who = subject.instructors.find(
          (i) => instructorNameKey(i.name) === instructorNameKey(name),
        );
        result = await submit({
          instructorId: who?.id ?? null,
          reviewedName: name,
          dept: course.slice(0, 4),
          course,
          ...fields,
        });
      }
    } catch {
      return {
        kind: "words",
        words: `Couldn't send your review. Check your connection and try again.`,
      };
    }
    if (result.status === "invalid")
      return { kind: "problems", problems: result.problems };
    if (
      result.status === "published" ||
      result.status === "held" ||
      result.status === "rejected"
    ) {
      if (!existing && !demo)
        track("review_submitted", { outcome: result.status });
      noteToast(
        demo
          ? "Your review is up in this demo. It's gone when you reload."
          : result.status === "published"
            ? existing
              ? "Your edit is up."
              : "Your review is up."
            : writeResultWords(result, { editingPublished }),
      );
      if (existing) keepUnsentEdit(null);
      onDraft(null);
      if (open.current) onClose();
      return null;
    }
    return {
      kind: "words",
      words: writeResultWords(result, { editingPublished }),
    };
  };

  const asksWho = editing === null && subject.instructors.length > 1;
  const asksCourse = editing === null && subject.courses.length > 1;
  const keepDraft = useCallback(
    (fields: ReviewDraft) =>
      onDraft({
        ...fields,
        who: asksWho ? name : null,
        course: asksCourse ? course : null,
      }),
    [onDraft, asksWho, name, asksCourse, course],
  );
  // A waiting edit is what you last wrote, so the form starts from it.
  const written = existing?.pendingEdit ?? existing;
  const keepEdit = useCallback(
    (fields: ReviewDraft) =>
      keepUnsentEdit(
        written && sameWords(fields, written)
          ? null
          : {
              rating: fields.rating,
              termId: fields.termId,
              grade: fields.grade,
              body: fields.body,
            },
      ),
    [keepUnsentEdit, written],
  );
  const about = editing
    ? { name: editing.instructorName, course: editing.course }
    : {
        name: asksWho ? null : name,
        course: asksCourse ? null : course,
      };
  return (
    <ReviewsPopup
      title={existing ? "Edit your review" : "Write a review"}
      about={
        <>
          {about.name}
          {about.name && about.course ? " · " : null}
          {about.course ? <span className="ident">{about.course}</span> : null}
          {about.name || about.course ? " · " : null}
          Readers won't see who wrote it.
        </>
      }
      onClose={onClose}
    >
      {signedIn !== true ? (
        <SignInHere write={name ?? "1"}>
          Sign in with your UMD account to write it.
        </SignInHere>
      ) : (
        <ReviewForm
          // What you've picked may be a class you've reviewed: then these
          // are its words, not the ones you'd started.
          key={existing?.id ?? "new"}
          start={
            existing
              ? (unsentEdit ?? written)
              : (draft ?? { termId: subject.termId ?? null })
          }
          editing={existing !== null}
          onDraft={existing ? keepEdit : keepDraft}
          who={
            asksWho ? (
              <Pick
                label="Who taught you?"
                placeholder="Pick an instructor"
                value={name}
                options={subject.instructors.map((i) => ({
                  value: i.name,
                  label: i.name,
                  note: i.note,
                }))}
                onPick={setName}
              />
            ) : asksCourse ? (
              <Pick
                label="Which course?"
                placeholder="Pick a course"
                value={course}
                options={subject.courses.map((c) => ({
                  value: c,
                  label: c,
                  ident: true,
                }))}
                onPick={setCourse}
              />
            ) : null
          }
          whoMissing={
            existing
              ? null
              : name === null
                ? "Pick who taught you first."
                : course === null
                  ? "Pick the course first."
                  : null
          }
          onSend={async (fields) => {
            const failed = await send(fields);
            if (failed && !open.current)
              noteToast(
                existing
                  ? "Your edit wasn't saved"
                  : "Your review wasn't posted",
                { description: failureWords(failed) },
              );
            return failed;
          }}
          onClose={onClose}
          note={
            editingPublished && !demo
              ? "Your earlier words stay up while your edit is checked."
              : undefined
          }
        />
      )}
    </ReviewsPopup>
  );
}

/** A list's one item, when it has only one. */
const only = <T,>(items: readonly T[]): T | undefined =>
  items.length === 1 ? items[0] : undefined;

/** The form's one question about who or what, when the page can't say. */
function Pick({
  label,
  placeholder,
  value,
  options,
  onPick,
}: {
  label: string;
  placeholder: string;
  value: string | null;
  options: readonly {
    value: string;
    label: string;
    note?: string;
    ident?: boolean;
  }[];
  onPick: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="emph-label text-sm">
        {label}
      </label>
      <Select
        // Not picked yet: controlled still, by a value no choice has.
        value={value ?? ""}
        onValueChange={(picked) => {
          if (picked) onPick(String(picked));
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {options.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              note={o.note}
              className={o.ident ? "ident" : undefined}
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * The form itself, for whoever sends it: the rating, when, the grade and
 * the words, checked here before `onSend` hears of them. It says what's
 * missing when you press the button, which never goes gray for it.
 */
export function ReviewForm({
  start,
  editing = false,
  who,
  whoMissing = null,
  onSend,
  onDraft,
  onClose,
  note,
}: {
  start?: Partial<ReviewFields> | null;
  editing?: boolean;
  /** Who and what it's about, said or asked, at the form's top. */
  who?: ReactNode;
  /** What to say when `who` isn't answered yet. */
  whoMissing?: string | null;
  /** Null once it's sent; else what to fix. */
  onSend: (fields: ReviewFields) => Promise<ReviewFormFailure | null>;
  /** Hears of every change, so closing the form loses nothing. */
  onDraft: (draft: ReviewDraft) => void;
  onClose: () => void;
  /** A line over the buttons. */
  note?: string;
}) {
  const routes = useReviewsRoutes();
  const [rating, setRating] = useState<number | null>(start?.rating ?? null);
  const [termId, setTermId] = useState<TermId | null>(start?.termId ?? null);
  const [grade, setGrade] = useState<ReviewGrade | null>(start?.grade ?? null);
  const [body, setBody] = useState(start?.body ?? "");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<ReviewFormFailure | null>(null);
  const [said, setSaid] = useState(0);
  /** Says what to fix, again if it's the same as last time. */
  const say = (next: ReviewFormFailure | null) => {
    setFailure(next);
    setSaid((n) => n + 1);
  };
  // Picking who or what it asked for answers it, as a rating or words do.
  const [asked, setAsked] = useState(whoMissing);
  if (asked !== whoMissing) {
    setAsked(whoMissing);
    if (failure?.kind === "words") setFailure(null);
  }
  // The term under way and the ones before it, never one that hasn't
  // started (the catalog leads with the term people register for next).
  const [recentTerms] = useState(() =>
    reviewTermChoices(newYorkClock(Date.now()).date),
  );
  useEffect(() => {
    onDraft({ rating: rating ?? undefined, termId, grade, body });
  }, [onDraft, rating, termId, grade, body]);
  const ids = {
    body: useId(),
    help: useId(),
    term: useId(),
    grade: useId(),
    status: useId(),
  };
  const { min, max } = LENGTH_LIMITS.review;

  const send = async () => {
    const missing =
      whoMissing ??
      (rating === null
        ? "Pick a rating first."
        : body.trim() === ""
          ? "Write your review first."
          : null);
    if (missing !== null || rating === null) {
      say({ kind: "words", words: missing ?? "" });
      return;
    }
    const problems = stageZeroProblems(body);
    if (problems.length > 0) {
      say({ kind: "problems", problems });
      return;
    }
    setSending(true);
    setFailure(null);
    const failed = await onSend({ rating, termId, grade, body });
    setSending(false);
    say(failed);
  };

  const hasTerm = termId !== null && recentTerms.includes(termId);
  const termOptions = useMemo(
    () =>
      (termId && !hasTerm ? [...recentTerms, termId] : recentTerms).map(
        (id) => ({ value: id, label: termLabel(id) }),
      ),
    [recentTerms, termId, hasTerm],
  );
  const pickGrade = useCallback((value: string | null) => {
    const picked = ReviewGradeSchema.safeParse(value);
    setGrade(picked.success ? picked.data : null);
  }, []);

  return (
    <form
      aria-label={editing ? "Edit your review" : "Write a review"}
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sending) void send();
      }}
    >
      {who}

      <RatingInput
        // Its stars on the form's edge, their focus ring's room outside it.
        className="-ml-1"
        value={rating}
        onChange={(next) => {
          setRating(next);
          if (failure?.kind === "words") setFailure(null);
        }}
      />

      <div className="grid grid-cols-2 gap-3">
        <OptionalPick
          id={ids.term}
          label="When you took it"
          tooltip="Optional"
          value={termId}
          options={termOptions}
          onPick={setTermId}
        />
        <OptionalPick
          id={ids.grade}
          label="Your grade"
          tooltip="Optional; it never changes the grades on the page"
          value={grade}
          options={GRADE_OPTIONS}
          onPick={pickGrade}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={ids.body} className="emph-label text-sm">
          Your review
        </label>
        <Textarea
          id={ids.body}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            // Once a problem is showing, it goes as soon as it's fixed.
            if (failure?.kind === "problems") {
              const left = stageZeroProblems(e.target.value);
              setFailure(
                left.length > 0 ? { kind: "problems", problems: left } : null,
              );
            } else if (failure) setFailure(null);
          }}
          aria-describedby={ids.help}
          rows={6}
          maxLength={max * 2}
          data-private
          className="resize-y"
          placeholder="What should someone deciding on this class know?"
        />
        <p
          id={ids.help}
          className="tnum flex justify-between gap-3 text-muted text-xs"
        >
          <span>
            {min} to {max.toLocaleString("en-US")} characters, about the
            teaching and the course.{" "}
            <Link
              to={routes.policy}
              target="_blank"
              className="whitespace-nowrap underline underline-offset-2 hover:text-fg"
            >
              What's allowed
            </Link>
          </span>
          <span className={cn(body.length > max && "text-fg")}>
            {body.length.toLocaleString("en-US")}
          </span>
        </p>
      </div>

      <div>
        <FormStatus id={ids.status} said={said}>
          {failure ? <FailureNote failure={failure} body={body} /> : null}
        </FormStatus>
        {note ? <p className="pb-3 text-muted text-xs">{note}</p> : null}
        <div className="flex items-center justify-end gap-2">
          <WithTooltip label="Close the form" shortcut="Esc">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              disabled={sending}
            >
              Cancel
            </Button>
          </WithTooltip>
          <Button
            type="submit"
            aria-disabled={sending}
            aria-describedby={ids.status}
          >
            {sending ? "Checking…" : editing ? "Save changes" : "Post review"}
          </Button>
        </div>
      </div>
    </form>
  );
}

/**
 * One optional pick, "Rather not say" first. Memoized: a closed Select
 * still renders its items, and this keeps them out of every keystroke in the
 * review itself.
 */
export const OptionalPick = memo(function OptionalPick({
  id,
  label,
  tooltip,
  value,
  options,
  onPick,
}: {
  id: string;
  label: string;
  tooltip: string;
  value: string | null;
  options: readonly { value: string; label: string }[];
  onPick: (value: string | null) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="emph-label text-sm">
        {label}
      </label>
      <Select
        value={value ?? NOT_SAID}
        onValueChange={(picked) => onPick(picked === NOT_SAID ? null : picked)}
      >
        <WithTooltip label={tooltip}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
        </WithTooltip>
        <SelectContent className="max-h-72">
          <SelectItem value={NOT_SAID}>Rather not say</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
});

function FailureNote({
  failure,
  body,
}: {
  failure: ReviewFormFailure;
  body: string;
}) {
  if (failure.kind === "words") return failure.words;
  return (
    <ul className="flex flex-col gap-1">
      {failure.problems.map((p) => (
        <li key={`${p.code}-${p.span?.[0] ?? ""}`}>
          {reviewProblemWords(p.code)}
          {p.span ? (
            <>
              {" "}
              <q className="ident bg-warn-soft px-1 text-warn" data-private>
                {body.slice(p.span[0], p.span[1])}
              </q>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
