import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  type ConnectAnswer,
  connectWords,
  feedLinkProblem,
  parseFeedLink,
} from "~/core/todo";
import { askForPush } from "~/features/notifications/push-ask";
import { usePressWord } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { Input } from "~/ui/input";
import { OutsideLink } from "~/ui/outside-link";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { connectElms } from "./todo-mutations";
import { todoKeys } from "./todo-queries";

// Connecting ELMS (docs/V3.md §3.2): three steps and a paste. The link is a
// secret: it's checked here for its shape, sent only in `todo/connect`'s
// body, never echoed back, and gone once the answer comes. When our own server
// never answered it's back in the field, to send again.

/** Where Calendar Feed is: step one of connecting. */
export const ELMS_CALENDAR_URL = "https://umd.instructure.com/calendar";

export const WHAT_COMES_THROUGH =
  "You'll see assignments, quizzes and exams with a due date, and events your professors put on the ELMS calendar. Undated work and grades don't come through.";

export const LINK_IS_SECRET =
  "This link is a secret: anyone with it can read your due dates. We keep it encrypted and fetch it from our server, so reminders work when the app's closed. Disconnect any time.";

/**
 * Said while ELMS is asked. Connecting waits up to 25 seconds for Canvas to
 * build the feed, so the wait gets a reason, in words rather than a spinner.
 */
export const CONNECT_WAIT =
  "ELMS gathers every course's dates when we ask, so this can take up to half a minute.";

/** The three steps; the last holds the form where a page gives it one. */
export function ConnectSteps({ children }: { children?: ReactNode }) {
  const press = usePressWord();
  const steps = [
    <p key="open">
      Open{" "}
      <WithTooltip label="Opens your ELMS calendar in a new tab">
        <OutsideLink
          href={ELMS_CALENDAR_URL}
          className="underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
        >
          your ELMS calendar
        </OutsideLink>
      </WithTooltip>
      .
    </p>,
    <p key="copy">
      {press} Calendar Feed at the bottom right and copy the link.
    </p>,
    children ?? <p key="paste">Paste it here.</p>,
  ];
  return (
    <ol className={cn("flex flex-col", children ? "gap-4" : "gap-1")}>
      {steps.map((step, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: three fixed steps
        <li key={i} className="flex gap-3">
          <span aria-hidden="true" className="tnum w-3 shrink-0 text-muted">
            {i + 1}
          </span>
          <div className="min-w-0 flex-1">{step}</div>
        </li>
      ))}
    </ol>
  );
}

export function ConnectForm({
  onConnected,
  submitLabel = "Connect ELMS",
  label = "ELMS calendar link",
  autoFocus = false,
}: {
  onConnected?: () => void;
  submitLabel?: string;
  /** The field's label. */
  label?: string;
  /** Focus the field as it appears (it was asked for). */
  autoFocus?: boolean;
}) {
  const client = useQueryClient();
  const [value, setValue] = useState("");
  // Any form's check counts: Todo's Sync popover closed and opened again has
  // a new form, and ELMS can take half a minute.
  const checking = useIsMutating({ mutationKey: todoKeys.connect }) > 0;
  const [sending, setSending] = useState(false);
  const busy = sending || checking;
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const [answer, setAnswer] = useState<ConnectAnswer | "empty" | null>(null);
  const inputId = useId();
  const answerId = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const pasted = value;
    setAnswer(null);
    if (pasted.trim() === "") {
      setAnswer("empty");
      return;
    }
    // Not the feed link: it never leaves the browser, so it stays in the
    // field to fix, and the answer says what it is instead (never echoing it).
    if (parseFeedLink(pasted) === null) {
      setAnswer({ status: "invalid-link", problem: feedLinkProblem(pasted) });
      track("todo_connect_result", { outcome: "invalid-link" });
      return;
    }
    // Cleared at once: the link lives only in this call now.
    setValue("");
    setSending(true);
    const result = await connectElms(client, pasted);
    setSending(false);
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
    // The form's gone (the popover closed): a note says it instead.
    if (!here.current) {
      noteToast("ELMS didn't connect", { description: connectWords(result) });
      return;
    }
    if (result.status === "failed") setValue(pasted);
    setAnswer(result);
  };

  const note = busy
    ? CONNECT_WAIT
    : answer === "empty"
      ? "Paste your link first."
      : answer
        ? connectWords(answer)
        : null;

  return (
    <form
      // The link travels only in todo/connect's POST body, never in a URL,
      // where Cloudflare's request logs would keep it (V3.md §5.1). The
      // field has no name and the form posts, so even a submit before the
      // script runs can't put it in the address (feed-link.test.tsx).
      method="post"
      // What's wrong with a link is said under the field, in our words: the
      // browser's own check would stop a link without its https:// first.
      noValidate
      onSubmit={(e) => void submit(e)}
      aria-busy={busy}
      className="flex flex-col"
    >
      <label htmlFor={inputId} className="mb-1.5">
        {label}
      </label>
      <Input
        id={inputId}
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        data-private=""
        aria-describedby={note ? answerId : undefined}
        aria-invalid={answer !== null && !busy ? true : undefined}
        placeholder="umd.instructure.com/feeds/calendars/…"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (answer === "empty") setAnswer(null);
        }}
        // Not disabled: Enter in it would lose a keyboard its place.
        readOnly={busy}
        autoFocus={autoFocus}
        className="ph-no-capture"
      />
      {/* Always there, so a screen reader hears the wait and then the answer. */}
      <p
        id={answerId}
        role="status"
        className={cn(
          "mt-1.5 text-xs empty:hidden",
          busy ? "text-muted" : "text-error",
        )}
      >
        {note}
      </p>
      <Button type="submit" busy={busy} className="mt-3 self-start">
        {busy ? "Checking ELMS…" : submitLabel}
      </Button>
    </form>
  );
}
