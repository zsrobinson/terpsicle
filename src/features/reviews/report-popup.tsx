import { cn } from "cn";
import { useId, useState } from "react";
import { REPORT_REASON_WORDS } from "~/core/reviews";
import {
  REPORT_NOTE_MAX,
  type ReviewId,
  type ReviewReportReason,
  ReviewReportReasonSchema,
} from "~/core/schema";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { Textarea } from "~/ui/input";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { FormStatus } from "./form-status";
import { useSignedIn } from "./level";
import { ReviewsPopup } from "./popup";
import { useReviews } from "./reviews-store";
import { SignInHere } from "./sign-in-prompt";
import { useDemo } from "./site";

// "Report" in a review's ⋯ menu (V2 §9.3): pick why, add a note if it
// helps, send, in the popup writing uses. One report per person per review;
// the server decides what it does (enough reports hide it until a person
// looks). Signing in is asked for here, not before: reading never needs it.

/** Sends a report; null once it's in, else what to say. */
type SendReport = (report: {
  reason: ReviewReportReason;
  note: string | null;
}) => Promise<string | null>;

/** Asks for sign-in first, then sends the report to a moderator. */
export function ReportPopup({
  reviewId,
  onClose,
}: {
  reviewId: ReviewId;
  onClose: () => void;
}) {
  const demo = useDemo() !== null;
  const signedIn = useSignedIn();
  const report = useReviews((s) => s.report);
  return (
    <ReviewsPopup
      title="Report this review"
      about="The author never sees who reported it."
      onClose={onClose}
    >
      {signedIn !== true ? (
        <SignInHere>Sign in with your UMD account to report it.</SignInHere>
      ) : (
        <ReportFields
          onDone={onClose}
          onSend={async ({ reason, note }) => {
            try {
              const result = await report({ ref: reviewId, reason, note });
              if (result.status === "own")
                return "That's your review. You can edit or delete it instead.";
              if (result.status !== "reported")
                return "This review's gone already.";
              if (demo) noteToast("This is a demo, so nothing was sent.");
              else track("report_created", { surface: "review", reason });
              return null;
            } catch {
              return "Couldn't send your report. Check your connection and try again.";
            }
          }}
        />
      )}
    </ReviewsPopup>
  );
}

/** The report form itself, for whoever sends it. */
function ReportFields({
  onSend,
  onDone,
}: {
  onSend: SendReport;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<ReviewReportReason | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [words, setWords] = useState<string | null>(null);
  const [said, setSaid] = useState(0);
  const say = (next: string) => {
    setWords(next);
    setSaid((n) => n + 1);
  };
  const noteId = useId();
  const reasonId = useId();
  const statusId = useId();

  const send = async () => {
    if (!reason) {
      say("Pick what's wrong with it first.");
      return;
    }
    setSending(true);
    const failed = await onSend({
      reason,
      note: note.trim() === "" ? null : note.trim(),
    });
    setSending(false);
    if (failed === null) onDone();
    else say(failed);
  };

  return (
    <form
      aria-label="Report this review"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sending) void send();
      }}
    >
      <fieldset>
        <legend className="emph-label mb-1 text-sm">
          What's wrong with it?
        </legend>
        {/* The kit's rows, a native radio leading each: the reasons stay
              in view, and arrow keys move between them. */}
        <ul>
          {ReviewReportReasonSchema.options.map((r) => (
            <ListRow
              key={r}
              as="li"
              density="compact"
              size="panel"
              className="relative mx-0 px-0 max-md:min-h-11"
              lead={
                <input
                  type="radio"
                  id={`${reasonId}-${r}`}
                  name={reasonId}
                  value={r}
                  checked={reason === r}
                  onChange={() => {
                    setReason(r);
                    setWords(null);
                  }}
                  // Over the label's row-wide target, so it's pressed itself.
                  className="relative z-10 flex size-4 accent-accent"
                />
              }
            >
              <label
                htmlFor={`${reasonId}-${r}`}
                className={cn(
                  ROW_COVER,
                  "block cursor-pointer truncate",
                  reason === r ? "font-medium text-fg" : "text-muted",
                )}
              >
                {REPORT_REASON_WORDS[r]}
              </label>
            </ListRow>
          ))}
        </ul>
      </fieldset>
      <div className="flex flex-col gap-1">
        <label htmlFor={noteId} className="emph-label text-sm">
          Anything a moderator should know? (optional)
        </label>
        <Textarea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={REPORT_NOTE_MAX}
          rows={2}
          data-private
          className="resize-none"
        />
      </div>
      <div>
        <FormStatus id={statusId} said={said}>
          {words}
        </FormStatus>
        <div className="flex items-center justify-end gap-2">
          <WithTooltip label="Close without reporting" shortcut="Esc">
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          </WithTooltip>
          <Button
            type="submit"
            aria-disabled={sending}
            aria-describedby={statusId}
          >
            {sending ? "Sending…" : "Send report"}
          </Button>
        </div>
      </div>
    </form>
  );
}
