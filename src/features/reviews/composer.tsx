import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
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
  type DeptCode,
  type InstructorId,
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
import { Card } from "~/ui/card";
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
import { useReviews } from "./reviews-store";

// The review form (V2 §7.4): stars, when you took it, your grade (optional)
// and your words. Stage 0 runs here first, so a link or a phone number comes
// back at once with the specific fix; then the server checks it (a few
// seconds: "Checking…"). A second review of the same class edits the first.

/** Who and what the review is about. */
export interface ComposerTarget {
  /** Null for an instructor PlanetTerp doesn't know: the server mints one. */
  instructorId: InstructorId | null;
  /** The name as Testudo (or PlanetTerp) prints it. */
  reviewedName: string;
  dept: DeptCode;
  course: CourseCode;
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

/** Writes your review through the server, or edits the one you have. */
export function Composer({
  target,
  existing,
  termId: tookIn = null,
  onClose,
}: {
  target: ComposerTarget;
  /** Your live review of this class: the form edits it. */
  existing: MyReview | null;
  /** When your plans say you took it: "When you took it" starts there. */
  termId?: TermId | null;
  onClose: () => void;
}) {
  const submit = useReviews((s) => s.submit);
  const edit = useReviews((s) => s.edit);
  const editingPublished = existing?.status === "published";
  useEffect(() => track("review_form_opened", {}), []);

  const send = async (
    fields: ReviewFields,
  ): Promise<ReviewFormFailure | null> => {
    let result: ReviewWriteResult;
    try {
      result = existing
        ? await edit({ reviewId: existing.id, ...fields })
        : await submit({ ...target, ...fields });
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
      if (!existing) track("review_submitted", { outcome: result.status });
      noteToast(
        result.status === "published"
          ? existing
            ? "Your edit is up."
            : "Your review is up."
          : writeResultWords(result, { editingPublished }),
      );
      onClose();
      return null;
    }
    return {
      kind: "words",
      words: writeResultWords(result, { editingPublished }),
    };
  };

  // A Card: one thing that opens in place, with its own action.
  return (
    <Card>
      <ReviewForm
        // A waiting edit is what you last wrote, so the form starts from it.
        start={existing?.pendingEdit ?? existing ?? { termId: tookIn }}
        editing={existing !== null}
        who={
          <div>
            <h3 className="emph-heading text-base">
              {existing ? "Edit your review" : "Write a review"}
            </h3>
            <p className="text-muted text-sm">
              {target.reviewedName} ·{" "}
              <span className="ident">{target.course}</span> · Readers won't see
              who wrote it.
            </p>
          </div>
        }
        onSend={send}
        onClose={onClose}
        note={
          editingPublished
            ? "Your earlier words stay up while your edit is checked."
            : undefined
        }
      />
    </Card>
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
  onClose,
  note,
  policy = true,
}: {
  start?: Partial<ReviewFields> | null;
  editing?: boolean;
  /** Who and what it's about, said or asked, at the form's top. */
  who?: ReactNode;
  /** What to say when `who` isn't answered yet. */
  whoMissing?: string | null;
  /** Null once it's sent; else what to fix. */
  onSend: (fields: ReviewFields) => Promise<ReviewFormFailure | null>;
  onClose: () => void;
  /** A line beside the buttons. */
  note?: string;
  /** False where the policy's page isn't up (our pages are off). */
  policy?: boolean;
}) {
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
  // The term under way and the ones before it, never one that hasn't
  // started (the catalog leads with the term people register for next).
  const [recentTerms] = useState(() =>
    reviewTermChoices(newYorkClock(Date.now()).date),
  );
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
      onKeyDown={(e) => {
        // One already handled (a popup of its own) isn't for the form, which
        // would close and take the words with it.
        if (e.key === "Escape" && !sending && !e.defaultPrevented) onClose();
      }}
    >
      {who}

      <RatingInput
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
            teaching and the course.
            {policy ? (
              <>
                {" "}
                <Link
                  to="/reviews/policy"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-fg"
                >
                  What's allowed
                </Link>
              </>
            ) : null}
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
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            aria-disabled={sending}
            aria-describedby={ids.status}
          >
            {sending ? "Checking…" : editing ? "Save changes" : "Post review"}
          </Button>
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
          {note ? <span className="text-muted text-xs">{note}</span> : null}
        </div>
      </div>
    </form>
  );
}

/**
 * One optional pick, "Rather not say" first. Memoized: a closed Select
 * still renders its items, and this keeps them out of every keystroke in the
 * review box.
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
