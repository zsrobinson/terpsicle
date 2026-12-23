import { cn } from "cn";
import { ArrowUp, X } from "lucide-react";
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  insertMention,
  type Mentionable,
  mentionDraft,
  mentionMatches,
} from "~/core/chat";
import { answersHint, MODERATION_POLICY } from "~/core/moderation";
import {
  CHAT_TEXT_MAX,
  type ChatMessageId,
  saysSomething,
} from "~/core/schema";
import { useIsMobile } from "~/hooks/use-media-query";
import { lazyComponent } from "~/lib/lazy-component";
import { Button } from "~/ui/button";
import { GlideFill } from "~/ui/glide";
import { FIELD_BOX, FIELD_BOX_TEXT } from "~/ui/input";
import { pointerMoved } from "~/ui/pointer";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { POPUP_CARD } from "~/ui/popup";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { isComposing } from "./composing";
import { showNote } from "./undo";
import { useUnsent } from "./unsent";

// The composer (V2.md §8.6): plain text, Enter to send and Shift+Enter for a
// new line, and "What's allowed" one tap away. Nothing here says a message
// will be checked (the owner, 2026-09-27); a plain note, once per browser,
// shows when a draft looks like answers to graded work, and never stops it.
// It's there while the room connects too: a send then waits in the session.
// Typing "@" offers the room's members, and picking one writes their full
// name, which is how the object finds who to notify.

/** Show how much room is left once it's this little. */
const SHOW_LEFT = 200;

/** The graded-answers nudge, once per browser (it's a nudge, not a rule). */
const ANSWERS_HINT_KEY = "terpsicle:chat-answers-hint-seen";

export const ANSWERS_HINT =
  "This reads like answers to graded work, and your name goes on it.";

/**
 * "Posting here", until your first post: neutral and matter-of-fact, never a
 * lecture (the owner, 2026-09-28: "like you're a cop"), and nothing about a
 * bot reading every message (2026-09-27). Your name being on it says the
 * rest.
 */
export const ROOM_RULE =
  "Your name is on everything you post here, so posting answers to graded work is a bad idea.";

function answersHintSeen(): boolean {
  try {
    return localStorage.getItem(ANSWERS_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function markAnswersHintSeen(): void {
  try {
    localStorage.setItem(ANSWERS_HINT_KEY, "1");
  } catch {
    // Storage blocked: the nudge may show once more, which is fine.
  }
}

export function Composer({
  room,
  placeholder,
  label,
  disabledReason,
  onSend,
  onTyping,
  loadMembers,
  note = null,
  allowedOpen,
  onAllowedOpenChange,
  writing = false,
  onKeyboard = false,
  toastsAbove = null,
  typing = "",
  focusFirst = false,
  onFocused,
}: {
  /** The room it writes in: what you haven't sent there is kept (./unsent). */
  room: string;
  placeholder: string;
  /** The field's accessible name: "Message CMSC351 · everyone". */
  label: string;
  /** Why you can't write here (read-only), or null. */
  disabledReason: string | null;
  /** `replyTo`: the message it answers, or null. */
  onSend: (text: string, replyTo: ChatMessageId | null) => void;
  onTyping: () => void;
  /** The room's members, for @-mentions; without it, no autocomplete. */
  loadMembers?: () => Promise<readonly Mentionable[]>;
  /** A sentence before "What's allowed", until your first post. */
  note?: string | null;
  /** "What's allowed", opened from the room's Options too. */
  allowedOpen?: boolean;
  onAllowedOpenChange?: (open: boolean) => void;
  /**
   * On a phone, the field has the keyboard: "What's allowed" is off the
   * line under it (it's in the room's Options too).
   */
  writing?: boolean;
  /**
   * On a phone, the keyboard is up under the field: the field sits on it,
   * and the line under the field (who's typing, what's left) waits just
   * over the field instead, where words coming and going move nothing.
   */
  onKeyboard?: boolean;
  /**
   * What sits right over the composer and toasts shouldn't cover either
   * (the room's reminder card), while it shows.
   */
  toastsAbove?: HTMLElement | null;
  /** "Noor is typing…", at the end of the line under the field. */
  typing?: string;
  /** Starts in the field: you've just joined, to write. */
  focusFirst?: boolean;
  /** The field has taken that focus, so a later one doesn't take it again. */
  onFocused?: () => void;
}) {
  const unsent = useUnsent(room);
  const { text: draft, write: setDraft, replyingTo, cancelReply } = unsent;
  const [caret, setCaret] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const text = draft.trim();
  const mentions = useMentions(draft, caret, loadMembers);
  // Where the caret goes after a mention is put in, once React has the text.
  const placeCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = placeCaret.current;
    if (at === null || !field.current) return;
    placeCaret.current = null;
    field.current.setSelectionRange(at, at);
    setCaret(at);
  });
  const [hintSeen, setHintSeen] = useState(answersHintSeen);
  const hint = useMemo(
    () => !hintSeen && !!text && answersHint(text),
    [hintSeen, text],
  );

  // Before the read-only return: hooks run in the same order every time.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useToastsAbove(box, toastsAbove);
  // Reply goes straight to the field, as Discord's does. One you left here
  // and came back to doesn't: opening a room is to read it.
  const replyId = replyingTo?.id ?? null;
  const focusedFor = useRef(replyId);
  useEffect(() => {
    if (focusedFor.current === replyId) return;
    focusedFor.current = replyId;
    if (replyId) field.current?.focus();
  }, [replyId]);

  useEffect(() => {
    if (!focusFirst || !field.current) return;
    field.current.focus();
    onFocused?.();
  }, [focusFirst, onFocused]);

  if (disabledReason)
    return (
      <p className="px-4 pt-2 pb-[max(--spacing(4),var(--safe-bottom))] text-center text-muted text-sm">
        {disabledReason}
      </p>
    );

  // A mention put in, or words put back, can run past the field's own limit.
  const left = CHAT_TEXT_MAX - draft.length;
  const sendable = saysSomething(text) && left >= 0;
  const send = () => {
    if (!sendable) {
      field.current?.focus();
      return;
    }
    // Seen once, it's done its job; the message goes either way.
    if (hint) {
      markAnswersHintSeen();
      setHintSeen(true);
    }
    onSend(text, replyingTo?.id ?? null);
    unsent.clear();
    field.current?.focus();
  };
  const pick = (who: Mentionable) => {
    if (!mentions.draft) return;
    const next = insertMention(draft, mentions.draft, caret, who.name);
    // The name is in: its "@" offers nothing more.
    mentions.dismiss();
    setDraft(next.text);
    placeCaret.current = next.caret;
    field.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const composing = isComposing(e);
    if (mentions.open && !composing) {
      const n = mentions.matches.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        mentions.setActive(
          (mentions.active + (e.key === "ArrowDown" ? 1 : n - 1)) % n,
        );
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const who = mentions.matches[mentions.active];
        if (who) pick(who);
        return;
      }
      if (e.key === "Escape") {
        // Closes the list only; the view's Esc waits for the next one.
        e.preventDefault();
        e.stopPropagation();
        mentions.dismiss();
        return;
      }
    }
    if (e.key === "Escape" && replyingTo) {
      e.preventDefault();
      e.stopPropagation();
      cancelReply();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !composing) {
      e.preventDefault();
      send();
    }
  };
  const listId = `${id}-mentions`;
  const optionId = (i: number) => `${id}-mention-${i}`;
  return (
    // The page's bottom edge on a phone: clear of the home indicator, until
    // the keyboard comes up over it. The keyboard, not the field's focus: a
    // field can keep focus with its keyboard put away (Android's Back), and
    // the composer then rests where it did before.
    <div
      ref={setBox}
      className={cn(
        "relative shrink-0 px-4",
        onKeyboard ? "pb-2" : "pb-[max(--spacing(3),var(--safe-bottom))]",
      )}
    >
      {mentions.open ? (
        <div
          id={listId}
          role="listbox"
          aria-label="Mention someone in this room"
          className={cn(
            "absolute right-4 bottom-full left-4 isolate z-20 mb-1 max-w-80 overflow-hidden p-1",
            POPUP_CARD,
          )}
        >
          <GlideFill />
          {mentions.matches.map((who, i) => (
            <div
              key={who.directoryId}
              id={optionId(i)}
              role="option"
              tabIndex={-1}
              aria-selected={i === mentions.active}
              data-glide-item=""
              data-state={i === mentions.active ? "previewed" : undefined}
              // Before the field's blur, so the pick lands in the draft.
              onMouseDown={(e) => e.preventDefault()}
              // A pointer that moves: who it's on is who Enter picks.
              onPointerMove={(e) => {
                if (pointerMoved(e.nativeEvent)) mentions.setActive(i);
              }}
              onClick={() => pick(who)}
              onKeyDown={() => {}}
              // Classmates' names: boxed out of feedback screenshots.
              data-private=""
              className={cn(
                "truncate px-2 py-1.5 text-sm max-md:py-3",
                RADIUS.row,
              )}
            >
              {who.name}
            </div>
          ))}
        </div>
      ) : null}
      <div className={FIELD_BOX}>
        {replyingTo ? (
          <div
            data-testid="replying-to"
            className="flex items-center gap-2 pl-2 text-muted text-xs"
          >
            <p className="min-w-0 flex-1 truncate">
              Replying to{" "}
              <span className="text-fg" data-private="">
                {replyingTo.name}
              </span>
            </p>
            <WithTooltip label="Cancel reply" shortcut="Esc">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Cancel reply"
                onClick={() => {
                  cancelReply();
                  field.current?.focus();
                }}
              >
                <X />
              </Button>
            </WithTooltip>
          </div>
        ) : null}
        <div className="flex items-end gap-1">
          <label htmlFor={id} className="sr-only">
            {replyingTo ? `Reply to ${replyingTo.name}` : label}
          </label>
          <textarea
            id={id}
            ref={field}
            value={draft}
            placeholder={placeholder}
            maxLength={CHAT_TEXT_MAX}
            rows={Math.min(6, draft.split("\n").length)}
            onChange={(e) => {
              setDraft(e.target.value);
              setCaret(e.target.selectionStart);
              if (e.target.value.trim()) onTyping();
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyDown={onKeyDown}
            aria-autocomplete={loadMembers ? "list" : undefined}
            aria-controls={mentions.open ? listId : undefined}
            aria-activedescendant={
              mentions.open ? optionId(mentions.active) : undefined
            }
            // One line is Send's height; it grows with what's in it, a
            // placeholder wrapped at large text too, up to six lines.
            className={cn(
              FIELD_BOX_TEXT,
              "max-h-[calc(6lh+--spacing(2))] px-2 py-1 text-base max-md:max-h-[calc(6lh+--spacing(4))] max-md:py-2",
            )}
          />
          <WithTooltip label="Send" shortcut="↵">
            <Button
              size="icon"
              // Quiet until there's something to send, then the room's one
              // filled button.
              variant={sendable ? "default" : "ghost"}
              aria-label="Send"
              aria-disabled={!sendable}
              className={cn(!sendable && "text-muted")}
              onClick={send}
            >
              <ArrowUp />
            </Button>
          </WithTooltip>
        </div>
      </div>
      <div
        className={cn(
          "flex min-h-4 items-center gap-3 px-3 text-muted text-xs",
          onKeyboard
            ? "pointer-events-none absolute inset-x-4 bottom-full bg-bg"
            : "mt-1.5 max-md:min-h-8",
        )}
      >
        <Allowed
          open={allowedOpen}
          onOpenChange={onAllowedOpenChange}
          triggerHidden={writing}
          // One thing at a time on the line: who's typing goes first. And a
          // phone's keyboard leaves the screen to the messages.
          note={writing || hint || typing ? null : note}
        />
        {hint ? (
          <span role="status" className="min-w-0">
            {ANSWERS_HINT}
          </span>
        ) : null}
        <span aria-live="polite" className="ml-auto min-w-0 truncate">
          {typing}
        </span>
        {left <= SHOW_LEFT ? (
          <span className="tnum shrink-0">
            {left < 0 ? `${-left} too many` : `${left} left`}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The composer's place while its room is on its way. */
export function ComposerSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "shrink-0 px-4 pb-[max(--spacing(3),var(--safe-bottom))]",
        className,
      )}
    >
      <div
        className={cn(FIELD_BOX, "flex h-10.5 items-center px-3 max-md:h-12.5")}
      >
        <Skeleton className="h-3 w-40" />
      </div>
      <div className="mt-1.5 min-h-4 max-md:min-h-8" />
    </div>
  );
}

/**
 * The mention being typed and the members it matches. Members load the
 * first time an "@" is typed; Esc closes the list until the next "@".
 */
function useMentions(
  text: string,
  caret: number,
  load: (() => Promise<readonly Mentionable[]>) | undefined,
) {
  const [members, setMembers] = useState<readonly Mentionable[] | null>(null);
  const [selected, setSelected] = useState({ key: "", index: 0 });
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const draft = load ? mentionDraft(text, caret) : null;
  // It was that "@", not every one typed where it stood: the next message
  // often starts with one too.
  if (draft === null && dismissedAt !== null) setDismissedAt(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const wanted = draft !== null && members === null;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    loadRef
      .current?.()
      .then((list) => {
        if (live) setMembers(list);
      })
      .catch(() => {
        // No list this time; the next "@" tries again.
      });
    return () => {
      live = false;
    };
  }, [wanted]);
  const matches = draft && members ? mentionMatches(members, draft.query) : [];
  const open =
    draft !== null && matches.length > 0 && dismissedAt !== draft.start;
  // The highlight starts at the top again whenever the query changes.
  const key = draft ? `${draft.start}:${draft.query}` : "";
  return {
    draft,
    matches,
    open,
    active:
      selected.key === key ? Math.min(selected.index, matches.length - 1) : 0,
    setActive: (index: number) => setSelected({ key, index }),
    dismiss: () => setDismissedAt(draft?.start ?? null),
  };
}

const AllowedSheet = lazyComponent(
  () => import("./allowed-sheet").then((m) => m.AllowedSheet),
  AllowedFailed,
  { Loading: null },
);

/**
 * The sheet's code didn't come: there's no sheet to say so in, so a note
 * does, and "What's allowed" goes back to closed.
 */
function AllowedFailed({
  open,
  onOpenChange,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
}) {
  useEffect(() => {
    if (!open) return;
    onOpenChange(false);
    showNote(`${title} didn't load. Check your connection and try again.`);
    // For the next press: by then it may be here.
    void AllowedSheet.preload();
  }, [open, onOpenChange, title]);
  return null;
}

const ALLOWED_TRIGGER =
  "whitespace-nowrap text-left underline-offset-2 hover:text-fg hover:underline max-md:hit";

/** The same after a sentence: underlined, as a link in words is. */
const ALLOWED_TRIGGER_IN_WORDS = "underline decoration-hairline-strong";

/**
 * "What's allowed": chat's rules, in the words reviews use too. A popover on
 * a desktop, a sheet on a phone, as the room's other menus are.
 */
export function Allowed({
  open: opened,
  onOpenChange,
  triggerHidden = false,
  note = null,
}: {
  /** Leave both out and it keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Its words are off the page; a phone's Options still opens it. */
  triggerHidden?: boolean;
  /** A sentence that leads into it. */
  note?: string | null;
}) {
  const [own, setOwn] = useState(false);
  const open = opened ?? own;
  const change = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  const { title } = MODERATION_POLICY.chat;
  const titleId = useId();
  const phone = useIsMobile();
  // Once opened, the sheet stays mounted so it can slide away.
  const [used, setUsed] = useState(false);
  if (open && !used) setUsed(true);
  const trigger = cn(ALLOWED_TRIGGER, note && ALLOWED_TRIGGER_IN_WORDS);
  if (phone)
    return (
      <div>
        {note ? <span>{note} </span> : null}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          hidden={triggerHidden}
          className={trigger}
          onPointerDown={() => void AllowedSheet.preload()}
          onClick={() => change(true)}
        >
          {title}
        </button>
        {used ? (
          <AllowedSheet open={open} onOpenChange={change} title={title}>
            <AllowedRules />
          </AllowedSheet>
        ) : null}
      </div>
    );
  return (
    <Popover open={open} onOpenChange={change}>
      <div>
        {note ? <span>{note} </span> : null}
        <PopoverTrigger render={<button type="button" className={trigger} />}>
          {title}
        </PopoverTrigger>
      </div>
      <PopoverContent
        align="start"
        className="flex max-h-(--available-height) w-96 flex-col gap-3 overflow-y-auto"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="-mb-2 emph-title text-base">
          {title}
        </h2>
        <AllowedRules />
      </PopoverContent>
    </Popover>
  );
}

function AllowedRules() {
  const policy = MODERATION_POLICY.chat;
  return (
    <>
      <p className="text-muted">{policy.intro}</p>
      {policy.sections.map((section) => (
        <div key={section.heading} className="flex flex-col gap-1">
          <h3 className="emph-label">{section.heading}</h3>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-muted">
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-muted text-xs">{policy.process}</p>
    </>
  );
}

/**
 * Toasts (Undo after a delete, an edit, a report) sit just above the
 * composer while it's on screen, never over what you're typing, nor over
 * the card over it (`over`) while one shows: the kit's toasts rise to
 * `--toast-lift`, which this sets from the higher one's top, as they grow
 * and the window changes.
 */
function useToastsAbove(el: HTMLElement | null, over: HTMLElement | null) {
  useLayoutEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const place = () => {
      // The card box is hidden when it's empty: then the composer's top.
      const shown = over?.getBoundingClientRect();
      const top =
        shown && shown.height > 0
          ? Math.min(shown.top, el.getBoundingClientRect().top)
          : el.getBoundingClientRect().top;
      const above = window.innerHeight - top;
      root.style.setProperty(
        "--toast-lift",
        `${Math.max(0, Math.round(above)) + 8}px`,
      );
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    if (over) observer.observe(over);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      root.style.removeProperty("--toast-lift");
    };
  }, [el, over]);
}
