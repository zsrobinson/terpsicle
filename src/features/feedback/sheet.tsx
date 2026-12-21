import { cn } from "cn";
import { Bug, ImageUp, Lightbulb, Pencil, Pin } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useShallow } from "zustand/react/shallow";
import { browserName } from "~/core/feedback/context";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { useAccount } from "~/features/auth/account-store";
import { track } from "~/lib/analytics";
import { isApple, modKey } from "~/lib/shortcuts";
import { Button } from "~/ui/button";
import { Checkbox } from "~/ui/checkbox";
import { InlineError } from "~/ui/inline-error";
import { Textarea } from "~/ui/input";
import { PhraseLine } from "~/ui/phrase-line";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  pressedOn,
} from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { SegmentedControl } from "~/ui/segmented-control";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { type SheetMode, useDraft } from "./draft-store";
import { usePins } from "./pin-store";
import { RedactEditor } from "./redact-editor";
import {
  releaseShot,
  ShotTooBigError,
  shotFromFile,
  takeScreenshot,
} from "./screenshot";
import {
  APP_VERSION,
  currentTheme,
  feedbackPagePath,
  sendDraft,
  sendFailure,
  TOO_BIG,
} from "./send";

// The feedback sheet (docs/FEEDBACK.md): pick the kind, say what happened
// or what would help, and choose what goes with it. Loaded on first hover
// or focus of "Send feedback" (./feedback-button.tsx). A popover on
// desktop, a drawer on phones; closing keeps the draft.

export const PRODUCT_NAMES: Record<FeedbackProduct, string> = {
  schedule: "Schedule",
  reviews: "Reviews",
  chat: "Chat",
  plan: "Plan",
  todo: "Todo",
  site: "Terpsicle",
  settings: "Settings",
  admin: "Admin",
};

/**
 * Runs `work` once the next frame has painted and the page is idle (or after
 * a second at most). Returns a cancel.
 */
function afterPaint(work: () => void): () => void {
  let frame = 0;
  let idle: (() => void) | null = null;
  frame = requestAnimationFrame(() => {
    // The frame after the one that paints the sheet: it's on screen.
    frame = requestAnimationFrame(() => {
      if (typeof requestIdleCallback === "function") {
        const id = requestIdleCallback(work, { timeout: 1000 });
        idle = () => cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(work, 0);
        idle = () => window.clearTimeout(id);
      }
    });
  });
  return () => {
    cancelAnimationFrame(frame);
    idle?.();
  };
}

/**
 * Takes a new screenshot unless the person edited or chose one. Closing the
 * sheet stops it; `hurry` (Send, pressed while it's taken) has it stop
 * waiting for a pause in typing.
 */
function useFreshScreenshot(hurry: RefObject<(() => void) | null>) {
  const includeShot = useDraft((s) => s.includeShot);
  const mode = useDraft((s) => s.mode);
  useEffect(() => {
    if (!includeShot || mode === "pin") return;
    const { shot, setShot } = useDraft.getState();
    if (shot.status === "taking") return;
    if (shot.status === "ready" && (shot.shot.edited || shot.shot.fromFile))
      return;
    let current = true;
    const stopped = new AbortController();
    const hurried = new AbortController();
    hurry.current = () => hurried.abort();
    setShot({ status: "taking" });
    // Off the click that opened the sheet: it paints first, then the copy
    // starts when the page is idle.
    const cancel = afterPaint(() => {
      takeScreenshot({
        signal: stopped.signal,
        hurry: hurried.signal,
      }).then(
        (next) => {
          if (current)
            useDraft.getState().setShot({ status: "ready", shot: next });
          // Closed while it was taken: nobody will see it.
          else releaseShot(next);
        },
        (error: unknown) => {
          // Closed while it was taken: stopped, not failed.
          if (!current) return;
          console.warn("Feedback screenshot failed", error);
          useDraft.getState().setShot({
            status: "failed",
            reason: error instanceof ShotTooBigError ? "too-big" : "error",
          });
        },
      );
    });
    return () => {
      current = false;
      cancel();
      stopped.abort();
      hurry.current = null;
      // Closed before it finished: take it again next time.
      if (useDraft.getState().shot.status === "taking")
        useDraft.getState().setShot({ status: "none" });
    };
  }, [includeShot, mode, hurry]);
}

const MODES: {
  id: SheetMode;
  label: string;
  /** Its word on the pill; `label` is its name, which says it whole. */
  short: string;
  icon: ReactNode;
}[] = [
  {
    id: "bug",
    label: "Report a bug",
    short: "Bug",
    icon: <Bug aria-hidden="true" />,
  },
  {
    id: "idea",
    label: "Suggest a feature",
    short: "Feature",
    icon: <Lightbulb aria-hidden="true" />,
  },
  {
    id: "pin",
    label: "Pin a note",
    short: "Pin",
    icon: <Pin aria-hidden="true" />,
  },
];

/**
 * The kind of feedback: one of two (three for admins), so the kit's
 * segmented pill, never check chips (review round 14). Its segments are
 * equal columns, so they say a word each ("Bug", "Feature"), the whole
 * label in their names: "Suggest a feature" overran its half of the pill
 * on a 320px phone.
 */
function KindPicker({ admin }: { admin: boolean }) {
  const mode = useDraft((s) => s.mode);
  const set = useDraft((s) => s.set);
  const modes = MODES.filter((m) => admin || m.id !== "pin");
  return (
    <SegmentedControl
      label="What kind of feedback"
      value={mode}
      onValueChange={(next) => set({ mode: next })}
      options={modes.map((m) => ({
        value: m.id,
        label: (
          <>
            {m.icon}
            {m.short}
          </>
        ),
        ariaLabel: m.label,
      }))}
    />
  );
}

// The kit's field, at a row's corner: a box of several lines inside the
// 14px dialog is concentric with it at 10px, not a pill.
const FIELD = cn("resize-y", RADIUS.row);

/**
 * One of the draft's words, read and written here: a key press renders this
 * field alone, not the sheet around it.
 */
function TextField({
  label,
  hint,
  optional = false,
  field,
  rows,
  autoFocus = false,
  placeholder,
}: {
  label: string;
  hint?: string;
  optional?: boolean;
  field: "text" | "expected";
  rows: number;
  autoFocus?: boolean;
  placeholder: string;
}) {
  const id = useId();
  const value = useDraft((s) => s[field]);
  const set = useDraft((s) => s.set);
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-baseline gap-1.5">
        <span className="font-medium text-xs">{label}</span>
        {optional ? <span className="text-faint text-xs">Optional</span> : null}
      </label>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => set({ [field]: e.target.value })}
        rows={rows}
        maxLength={4_000}
        // Autofocus in a sheet the person just opened is where they'd type.
        autoFocus={autoFocus}
        aria-describedby={hint ? `${id}-hint` : undefined}
        placeholder={placeholder}
        className={FIELD}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-faint text-xs">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Check({
  checked,
  onChange,
  label,
  says,
  off = says,
  testId,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** What checking it sends, under its label: a finger finds no tooltip. */
  says: string;
  /** In its place while it's off, if that has something else to say. */
  off?: string;
  testId: string;
}) {
  const id = useId();
  return (
    <div>
      {/* The kit's check, as Register's: its label is beside it, so the
          words take the click too. */}
      <div className="flex w-fit items-center gap-2 text-sm">
        <Checkbox
          id={id}
          aria-describedby={`${id}-says`}
          data-testid={testId}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <label htmlFor={id} className="cursor-pointer">
          {label}
        </label>
      </div>
      <p id={`${id}-says`} className="mt-0.5 pl-6 text-muted text-xs">
        {checked ? says : off}
      </p>
    </div>
  );
}

function ScreenshotPreview() {
  const shot = useDraft((s) => s.shot);
  const setShot = useDraft((s) => s.setShot);
  const [editing, setEditing] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    setShot({ status: "taking" });
    try {
      const next = await shotFromFile(picked);
      setShot(
        next
          ? { status: "ready", shot: next }
          : { status: "failed", reason: "unreadable" },
      );
    } catch (error) {
      setShot({
        status: "failed",
        reason: error instanceof ShotTooBigError ? "too-big" : "error",
      });
    }
  };

  const chooser = (
    <>
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="feedback-file"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <Button variant="ghost" onClick={() => file.current?.click()}>
        <ImageUp aria-hidden="true" />
        Choose an image instead
      </Button>
    </>
  );

  // One frame in every state, at the picture's size from the first paint:
  // nothing below it moves when the picture arrives.
  const frame = cn(
    "flex h-32 w-full items-center justify-center overflow-hidden border border-hairline bg-panel",
    RADIUS.inset,
  );
  const ready = shot.status === "ready";
  return (
    <div className="space-y-1 pl-6">
      {ready ? (
        <WithTooltip label="Black out or crop parts of it">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className={frame}
          >
            <img
              src={shot.shot.url}
              alt="The screenshot that will be sent"
              data-testid="feedback-shot"
              className="h-full w-auto object-contain"
            />
          </button>
        </WithTooltip>
      ) : shot.status === "failed" ? (
        <div className={cn(frame, "px-4")}>
          <p className="text-center text-muted text-xs">
            {shot.reason === "too-big"
              ? TOO_BIG
              : shot.reason === "unreadable"
                ? "That file isn't an image we can read. Try a PNG, JPEG or WebP."
                : "Couldn't take a screenshot. Choose an image, or send without one."}
          </p>
        </div>
      ) : (
        <div className={cn(frame, "relative")}>
          {/* The frame's own corners: it clips the pulse to them. */}
          <Skeleton className={cn("absolute inset-0", RADIUS.inset)} />
          <p className="relative text-faint text-xs" role="status">
            Taking a screenshot…
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {/* Edit waits for the picture, in its place: the row doesn't move. */}
        <Button
          variant="ghost"
          disabled={!ready}
          onClick={() => setEditing(true)}
        >
          <Pencil aria-hidden="true" />
          Edit
        </Button>
        {chooser}
      </div>
      {editing && ready ? (
        <RedactEditor
          shot={shot.shot}
          onClose={() => setEditing(false)}
          onDone={(next) => {
            setShot({ status: "ready", shot: next });
            setEditing(false);
          }}
        />
      ) : null}
    </div>
  );
}

function PinModeFields({ onStartPin }: { onStartPin: () => void }) {
  const visible = usePins((s) => s.visible);
  const setVisible = usePins((s) => s.setVisible);
  return (
    <div className="space-y-3">
      <p className="text-muted text-xs">
        Pick any part of this page to leave a note on it. Esc stops. Pinned
        notes go to the feedback inbox, and only admins see their dots.
      </p>
      <Check
        checked={visible}
        onChange={setVisible}
        label="Show pins on this page"
        says="Numbered dots where notes were left."
        testId="feedback-show-pins"
      />
      <Button className="w-full" onClick={onStartPin}>
        <Pin aria-hidden="true" />
        Pick something to pin
      </Button>
    </div>
  );
}

/** The sheet's contents, the same in the popover and the drawer. */
export function FeedbackForm({
  product,
  onSent,
  onStartPin,
  autoFocus = true,
}: {
  product: FeedbackProduct;
  onSent: () => void;
  onStartPin: () => void;
  autoFocus?: boolean;
}) {
  // Not the words themselves: only whether there are any, so typing
  // doesn't render the whole sheet.
  const draft = useDraft(
    useShallow((s) => ({
      mode: s.mode,
      includeContext: s.includeContext,
      includeShot: s.includeShot,
      reply: s.reply,
      shotStatus: s.shot.status,
      set: s.set,
    })),
  );
  const ready = useDraft((s) => s.text.trim().length > 0);
  const signedIn = useAccount((s) => s.status === "signed-in");
  const admin = useAccount((s) => s.user?.isAdmin === true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Send pressed while the screenshot's taken: it goes once the picture's
  // in, never dropped.
  const [queued, setQueued] = useState(false);
  const hurry = useRef<(() => void) | null>(null);
  useFreshScreenshot(hurry);

  // Someone who stops being an admin mid-draft goes back to a bug.
  const mode = !admin && draft.mode === "pin" ? "bug" : draft.mode;
  const shotBusy = draft.includeShot && draft.shotStatus === "taking";

  const send = async () => {
    if (!ready || sending || mode === "pin") return;
    if (shotBusy) {
      setQueued(true);
      hurry.current?.();
      return;
    }
    setQueued(false);
    setSending(true);
    setError(null);
    try {
      const now = useDraft.getState();
      await sendDraft(
        {
          mode,
          text: now.text,
          expected: now.expected,
          includeContext: now.includeContext,
          includeShot: now.includeShot,
          reply: now.reply,
          shot: now.shot,
        },
        product,
        signedIn,
      );
      onSent();
    } catch (e) {
      setError(
        sendFailure(
          e,
          draft.includeShot && useDraft.getState().shot.status === "ready",
        ),
      );
    } finally {
      setSending(false);
    }
  };

  const latestSend = useRef(send);
  latestSend.current = send;
  useEffect(() => {
    if (!queued) return;
    // Its words cleared, or turned into a pin, while it waited: nothing to
    // send any more, and words typed next wait for their own press.
    if (!ready || mode === "pin") setQueued(false);
    else if (!shotBusy) void latestSend.current();
  }, [queued, ready, mode, shotBusy]);

  // Whole phrases, wrapping only between them, no line starting or ending
  // on "·" (docs/RULES.md §12; review round 17: a line began "· Light"),
  // and the build id kept with the theme, never alone (review round 16).
  const context = [
    PRODUCT_NAMES[product],
    feedbackPagePath(),
    browserName(navigator.userAgent),
    `${currentTheme() === "dark" ? "Dark" : "Light"} · ${APP_VERSION}`,
  ];

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (isApple ? e.metaKey : e.ctrlKey)) {
          e.preventDefault();
          void send();
        }
      }}
    >
      <KindPicker admin={admin} />
      {mode === "pin" ? (
        <PinModeFields onStartPin={onStartPin} />
      ) : (
        <>
          {mode === "bug" ? (
            <>
              <TextField
                key="bug"
                label="What happened?"
                field="text"
                rows={4}
                autoFocus={autoFocus}
                placeholder="I clicked… and then…"
              />
              <TextField
                label="What did you expect?"
                optional
                field="expected"
                rows={2}
                placeholder="I thought it would…"
              />
            </>
          ) : (
            <TextField
              key="idea"
              label="What would help?"
              field="text"
              rows={5}
              autoFocus={autoFocus}
              placeholder="It'd help if…"
            />
          )}
          <div className="space-y-2">
            <Check
              checked={draft.includeContext}
              onChange={(includeContext) => draft.set({ includeContext })}
              label="Include what I was doing"
              says="Your schedule or plan, settings, recent clicks and errors. Never your links or other people's words."
              off="Without this, bugs are harder for us to track down."
              testId="feedback-context"
            />
            <Check
              checked={draft.includeShot}
              onChange={(includeShot) => draft.set({ includeShot })}
              label="Include a screenshot"
              says="With names, messages and block labels blacked out."
              off="Without a screenshot, it's harder to see what you saw."
              testId="feedback-screenshot"
            />
            {draft.includeShot ? <ScreenshotPreview /> : null}
            {signedIn ? (
              <Check
                checked={draft.reply}
                onChange={(reply) => draft.set({ reply })}
                label="You can reply by email"
                says="One email, when it's fixed. Off, we don't keep who sent it."
                testId="feedback-reply"
              />
            ) : null}
          </div>
          <p
            // Clips the separator of a phrase that starts a line
            // (`PhraseLine`); only a phrase wider than the line (a long
            // path) breaks.
            className="overflow-hidden break-words text-faint text-xs"
            data-testid="feedback-context-line"
          >
            <PhraseLine phrases={context} />
          </p>
          {/* Send is the way to try again, right below. */}
          {error ? <InlineError className="py-0" message={error} /> : null}
          <WithTooltip label="Send feedback" shortcut={modKey("↵")}>
            <Button
              type="submit"
              disabled={!ready || sending || queued}
              aria-busy={sending || queued || undefined}
            >
              {/* Pressed while the screenshot's taken, it says it's sending
                  and goes when the picture's in; the preview says why. */}
              {sending || queued ? "Sending…" : "Send feedback"}
            </Button>
          </WithTooltip>
        </>
      )}
    </form>
  );
}

function useStartPinning(close: () => void) {
  return () => {
    close();
    usePins.getState().setPicking(true);
  };
}

/** Phones: the sheet in a bottom drawer. */
function FeedbackDrawer({
  open,
  onOpenChange,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: FeedbackProduct;
}) {
  const startPin = useStartPinning(() => onOpenChange(false));
  return (
    // The kit's sheet; the screenshot leaves it, its backdrop and the page's
    // scale-back out (./screenshot.ts).
    <Sheet open={open} onOpenChange={onOpenChange} data-feedback-ui="">
      <SheetTitle className="px-4 pt-3 pb-2 font-semibold text-base tracking-tight">
        Send feedback
      </SheetTitle>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pb-6">
        <FeedbackForm
          product={product}
          onSent={() => onOpenChange(false)}
          onStartPin={startPin}
          // Phones: the keyboard would cover the picker before it's read.
          autoFocus={false}
        />
      </div>
    </Sheet>
  );
}

/** Desktop: the sheet in a popover under the button. */
function FeedbackPopover({
  open,
  onOpenChange,
  anchor,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: RefObject<HTMLButtonElement | null>;
  product: FeedbackProduct;
}) {
  const startPin = useStartPinning(() => onOpenChange(false));
  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // The button toggles it: a press on it isn't a click away.
        if (pressedOn(anchor, details)) details.cancel();
        else onOpenChange(next);
      }}
    >
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        data-feedback-ui=""
        align="end"
        aria-label="Send feedback"
        role="dialog"
        className="max-h-(--available-height) w-[380px] overflow-y-auto"
        finalFocus={anchor}
      >
        <h2 className="emph-title mb-3 text-base">Send feedback</h2>
        <FeedbackForm
          product={product}
          onSent={() => onOpenChange(false)}
          onStartPin={startPin}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * The sheet, opened by "Send feedback" (./feedback-button.tsx): a popover
 * on desktop, a drawer on phones. Counts each opening.
 */
export function FeedbackSurface({
  open,
  onOpenChange,
  anchor,
  mobile,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: RefObject<HTMLButtonElement | null>;
  mobile: boolean;
  product: FeedbackProduct;
}) {
  useEffect(() => {
    if (open) track("feedback_opened", { product });
  }, [open, product]);
  return mobile ? (
    <FeedbackDrawer open={open} onOpenChange={onOpenChange} product={product} />
  ) : (
    <FeedbackPopover
      open={open}
      onOpenChange={onOpenChange}
      anchor={anchor}
      product={product}
    />
  );
}
