import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ExternalLink } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import {
  type ConnectAnswer,
  connectWords,
  feedLinkProblem,
  parseFeedLink,
} from "~/core/todo";
import { askForPush } from "~/features/notifications/push-ask";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { Input } from "~/ui/input";
import { WithTooltip } from "~/ui/tooltip";
import { connectElms } from "./todo-mutations";

// Connecting ELMS (docs/V3.md §3.2): three steps and a paste. The link is a
// secret: it's checked here for its shape, sent only in `todo/connect`'s
// body, never echoed back, and cleared as soon as the answer comes.

/** Where Calendar Feed is: step one of connecting. */
export const ELMS_CALENDAR_URL = "https://umd.instructure.com/calendar";

export const WHAT_COMES_THROUGH =
  "Assignments, quizzes and exams with a due date, and events your professors put on the ELMS calendar. Undated work and grades don't come through.";

export const LINK_IS_SECRET =
  "This link is a secret: anyone with it can read your due dates. We keep it encrypted and fetch it from our server, so reminders work when the app's closed. Disconnect any time.";

/**
 * Said while ELMS is asked. Connecting waits up to 25 seconds for Canvas to
 * build the feed, so the wait gets a reason, in words rather than a spinner.
 */
export const CONNECT_WAIT =
  "ELMS gathers every course's dates when we ask, so this can take up to half a minute.";

export function ConnectSteps() {
  return (
    <ol className="list-decimal space-y-1 pl-4 text-fg marker:text-muted">
      <li>
        Open{" "}
        <WithTooltip label="Opens your ELMS calendar in a new tab">
          <a
            href={ELMS_CALENDAR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
          >
            your ELMS calendar
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </WithTooltip>
        .
      </li>
      <li>Click Calendar Feed at the bottom right and copy the link.</li>
      <li>Paste it here.</li>
    </ol>
  );
}

export function ConnectForm({
  onConnected,
  submitLabel = "Connect ELMS",
  stacked = false,
  autoFocus = false,
}: {
  onConnected?: () => void;
  submitLabel?: string;
  /** The button under the field at every width (Todo's side panel). */
  stacked?: boolean;
  /** Focus the field as it appears (it was asked for). */
  autoFocus?: boolean;
}) {
  const client = useQueryClient();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<ConnectAnswer | null>(null);
  const inputId = useId();
  const answerId = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const pasted = value;
    setAnswer(null);
    // Not the feed link: it never leaves the browser, so it stays in the
    // field to fix, and the answer says what it is instead (never echoing it).
    if (parseFeedLink(pasted) === null) {
      setAnswer({ status: "invalid-link", problem: feedLinkProblem(pasted) });
      track("todo_connect_result", { outcome: "invalid-link" });
      return;
    }
    // Cleared at once: the link lives only in this call now.
    setValue("");
    setBusy(true);
    const result = await connectElms(client, pasted);
    setBusy(false);
    switch (result.status) {
      case "connected":
        track("todo_connect_result", { outcome: "connected" });
        onConnected?.();
        // Reminders just turned on (V3 §4): ask for them on this device.
        void askForPush("todo-connected");
        return;
      case "invalid-link":
        track("todo_connect_result", { outcome: "invalid-link" });
        break;
      case "unreachable":
      case "not-a-calendar":
        // Codes only: the reason never carries the link.
        track("todo_connect_result", {
          outcome: result.status,
          reason: result.reason,
        });
        break;
      default:
        // Our own server didn't answer: not an ELMS outcome.
        break;
    }
    setAnswer(result);
  };

  const note = busy ? CONNECT_WAIT : answer ? connectWords(answer) : null;

  return (
    <form
      // The link travels only in todo/connect's POST body, never in a URL,
      // where Cloudflare's request logs would keep it (V3.md §5.1). The
      // field has no name and the form posts, so even a submit before the
      // script runs can't put it in the address (feed-link.test.tsx).
      method="post"
      onSubmit={(e) => void submit(e)}
      aria-busy={busy}
      className="flex flex-col gap-1.5"
    >
      <label htmlFor={inputId} className="emph-label text-sm">
        ELMS calendar link
      </label>
      <div className={cn("flex flex-col gap-2", !stacked && "sm:flex-row")}>
        {/* Above the field, so it never covers Connect ELMS below it on phones. */}
        <WithTooltip
          label="Paste the link from Calendar Feed in ELMS"
          side="top"
        >
          <Input
            id={inputId}
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            data-private=""
            aria-describedby={note ? answerId : undefined}
            placeholder="umd.instructure.com/feeds/calendars/…"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={busy}
            autoFocus={autoFocus}
            // Grow only in the row: in the phone's column, flex-1 would
            // shrink the field to nothing.
            className={cn("ph-no-capture", !stacked && "sm:flex-1")}
          />
        </WithTooltip>
        <WithTooltip label="Check the link with ELMS and start showing your deadlines">
          <Button type="submit" disabled={busy || value.trim() === ""}>
            {busy ? "Checking ELMS…" : submitLabel}
          </Button>
        </WithTooltip>
      </div>
      {/* Always there, so a screen reader hears the wait and then the answer. */}
      <p
        id={answerId}
        role="status"
        className={cn(
          "mt-0.5 text-sm empty:hidden",
          busy ? "text-muted" : "text-fg",
        )}
      >
        {note}
      </p>
    </form>
  );
}
