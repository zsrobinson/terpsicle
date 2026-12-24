import { createClientOnlyFn } from "@tanstack/react-start";
import { cn } from "cn";
import {
  Copy,
  Ellipsis,
  EyeOff,
  Flag,
  Link2,
  Pencil,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import {
  Fragment,
  type KeyboardEvent,
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { lazySurface } from "~/components/lazy-surface";
import {
  CHAT_REPORT_REASON_WORDS,
  type ChatItem,
  chatErrorWords,
  clockWords,
  DELETED_MESSAGE_WORDS,
  HELP_LINE_LINKS,
  HELP_LINE_WORDS,
  heldWords,
  linkPieces,
  messageTimeWords,
  REPLY_UNAVAILABLE_WORDS,
  replyQuoteLabel,
  roomPath,
  whenWords,
} from "~/core/chat";
import {
  CHAT_TEXT_MAX,
  type ChatAuthor,
  type ChatMessageId,
  type ChatReportReason,
  ChatReportReasonSchema,
  canAddReaction,
  type Reaction,
  type ReplyPreview,
  saysSomething,
} from "~/core/schema";
import { Avatar } from "~/features/auth/avatar";
import { copyText } from "~/features/share/clipboard";
import { MOBILE_QUERY, useIsMobile } from "~/hooks/use-media-query";
import { useOnline } from "~/hooks/use-online";
import { lazyComponent } from "~/lib/lazy-component";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
  ActionMenuSub,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import {
  CHIP_ROWS,
  CHIP_SELECTED,
  CHIP_TOUCH,
  CHIP_UNSELECTED,
} from "~/ui/chip";
import { GlideFill } from "~/ui/glide";
import { Textarea } from "~/ui/input";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { isComposing } from "./composing";
import {
  noteFrequentReaction,
  readFrequentReactions,
} from "./frequent-reactions";
import { showNote } from "./undo";

// One message (V2.md §8.6): the author's name and initials, the text as
// plain text (never HTML), reactions, and what only its author sees. A reply
// has the quote of what it answers over it, which takes you to the original.
// A message that wasn't posted is tinted yellow with one plain line saying
// why (the owner, 2026-09-28), never red; one still being checked looks sent.
// Hover, focus or a tap shows its actions; a right click, or a long press on
// a phone, opens them as a menu.

// The reaction picker and its emoji data load on the first React: about
// 50 KB that Chat itself never waits for (scripts/check-bundle.ts). Browser
// only, so the Worker's build leaves the data out.
const loadPicker = createClientOnlyFn(() => import("./emoji-picker"));
const PickerBody = lazyComponent(
  () => loadPicker().then((m) => m.EmojiPicker),
  () => (
    <p className="px-2 py-8 text-center text-muted text-sm">
      The emoji didn't load. Check your connection and try again.
    </p>
  ),
  // The picker's size while it comes, so it opens once, not twice.
  { Loading: () => <div className="h-90" /> },
);
const PickerSheet = lazySurface(
  () => loadPicker().then((m) => m.EmojiPickerSheet),
  "The emoji",
);

/** "Frequently used" in a message's right-click menu, at most. */
const MENU_REACTIONS = 8;

export interface MessageActions {
  /** Puts "Replying to" over the composer: the next send answers it. */
  reply: (item: ChatItem) => void;
  /** Scrolls to a message (a reply's original) and lights it briefly. */
  jumpTo: (id: ChatMessageId) => void;
  /** `signal` is Cancel after Save, offline: the waiting edit is taken back. */
  edit: (
    item: ChatItem,
    text: string,
    signal?: AbortSignal,
  ) => Promise<boolean>;
  remove: (item: ChatItem) => void;
  react: (item: ChatItem, reaction: Reaction, on: boolean) => void;
  retry: (item: ChatItem) => void;
  discard: (item: ChatItem) => void;
  /** Reports it and hides it for you, with Undo. */
  report: (item: ChatItem, reason: ChatReportReason) => void;
}

export const MessageRow = memo(function MessageRow({
  item,
  you,
  now,
  showHeader,
  quote = null,
  highlighted = false,
  writable,
  help = false,
  actions,
  toolsShown = false,
  onTools,
}: {
  item: ChatItem;
  you: ChatAuthor | null;
  now: number;
  /** First of a run by one person, or a reply: name, initials and time. */
  showHeader: boolean;
  /** What it answers, as the quote over it shows it; null if it answers none. */
  quote?: ReplyPreview | null;
  /** Just jumped to: lit for a moment. */
  highlighted?: boolean;
  writable: boolean;
  /** The help line goes under it (yours, and up). */
  help?: boolean;
  actions: MessageActions;
  /**
   * Its tools are up from a tap (a phone): one message's at a time, so the
   * room keeps them (`onTools` asks for them, or null to put them away).
   */
  toolsShown?: boolean;
  onTools: (id: ChatMessageId | null) => void;
}) {
  const selected = toolsShown;
  const [mode, setMode] = useState<"read" | "edit">("read");
  const mine = you !== null && item.author.directoryId === you.directoryId;
  const visible = item.moderation.state === "visible" && !item.local;
  const held = mine && !item.local ? heldWords(item.moderation) : null;
  const nowIso = new Date(now).toISOString();
  const when = whenWords(item.createdAt, nowIso);
  const canReply = writable && visible;
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  // The edit box goes with focus in it: a keyboard carries on from the
  // message. Not on a touch screen, where focus would bring its tools up.
  const refocus = useRef(false);
  const doneEditing = () => {
    const at = document.activeElement;
    refocus.current =
      at?.closest("[data-message-id]")?.getAttribute("data-message-id") ===
        item.id &&
      at.matches(":focus-visible") &&
      !window.matchMedia("(hover: none)").matches;
    setMode("read");
  };
  useLayoutEffect(() => {
    if (mode === "edit" || !refocus.current) return;
    refocus.current = false;
    document
      .querySelector<HTMLElement>(`[data-message-id="${CSS.escape(item.id)}"]`)
      ?.focus({ preventScroll: true });
  }, [mode, item.id]);

  const menu = !item.local && !item.deleted && mode === "read";
  const article = (
    <article
      aria-label={`${item.author.name}, ${when}`}
      data-message-id={item.id}
      // Where a deleted or reported message's focus goes (`useKeptFocus`).
      data-message-row={mode === "read" ? item.id : undefined}
      onPointerEnter={(e) => setPointed(e.pointerType !== "touch")}
      onPointerLeave={() => setPointed(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) =>
        setFocused(e.currentTarget.contains(e.relatedTarget as Node | null))
      }
      onPointerUp={(e) => {
        // A tap on a phone shows the message's actions; so does a long press.
        // A mouse hovers for them, except in a window as narrow as a phone.
        if (
          e.pointerType !== "touch" &&
          (e.button !== 0 || !window.matchMedia(MOBILE_QUERY).matches)
        )
          return;
        // Not a press in its menus or picker, which are elsewhere on the
        // page.
        if (!e.currentTarget.contains(e.target as Node)) return;
        if (
          (e.target as HTMLElement).closest("button, a, textarea, input, label")
        )
          return;
        onTools(selected ? null : item.id);
      }}
      data-held={held !== null ? "" : undefined}
      data-highlighted={highlighted ? "" : undefined}
      // A jump moves focus here, so a keyboard carries on from the original.
      tabIndex={-1}
      className={cn(
        "group relative px-2 focus-ring outline-none",
        RADIUS.row,
        // A run of one person's messages reads as one: the gap is between
        // people.
        showHeader ? "mt-3 py-1" : held !== null ? "py-1" : "py-0.5",
        held !== null
          ? // Only you see it.
            "bg-warn-soft"
          : highlighted
            ? "bg-hover"
            : cn(
                // Lit while its ⋯ menu, reaction picker or right-click menu
                // is open.
                "hover:bg-hover-weak menu-open:bg-hover-weak",
                selected && "bg-hover-weak",
              ),
      )}
    >
      {quote ? <ReplyQuote quote={quote} onJump={actions.jumpTo} /> : null}
      <div className="flex gap-3">
        <div className="w-8 shrink-0">
          {showHeader ? (
            <span className="block pt-0.5">
              <Avatar name={item.author.name} size="md" />
            </span>
          ) : (
            // The time of one message in a run, on hover; the article's own
            // name says it to a screen reader.
            <span
              aria-hidden="true"
              // The outer size is the message's, so the small time sits on its
              // first line's baseline.
              className="hidden whitespace-nowrap text-center text-base text-muted group-hover:block"
            >
              <span className="tnum text-xs">
                {clockWords(item.createdAt).replace(/[ap]m$/, "")}
              </span>
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {showHeader ? (
            <div className="flex items-baseline gap-2">
              <span
                className="truncate font-semibold text-base"
                data-private=""
              >
                {item.author.name}
              </span>
              <WithTooltip
                label={new Date(item.createdAt).toLocaleString("en-US")}
              >
                <time
                  dateTime={item.createdAt}
                  className="tnum shrink-0 text-muted text-xs"
                >
                  {messageTimeWords(item.createdAt, nowIso)}
                </time>
              </WithTooltip>
            </div>
          ) : null}
          {item.deleted ? (
            <p data-message-body="" className="text-base text-muted italic">
              {DELETED_MESSAGE_WORDS}
            </p>
          ) : mode === "edit" ? (
            <EditBox
              text={item.text}
              onCancel={doneEditing}
              onSave={async (text, signal) => {
                if (await actions.edit(item, text, signal)) doneEditing();
              }}
            />
          ) : (
            <p
              data-message-body=""
              // A classmate's words: boxed out of feedback screenshots.
              data-private=""
              className={cn(
                "whitespace-pre-wrap break-words text-base",
                item.local?.state === "failed" && "text-muted",
              )}
            >
              <MessageText text={item.text} />
              {item.editedAt ? (
                <WithTooltip
                  label={`Edited ${whenWords(item.editedAt, nowIso)}`}
                >
                  <span className="ml-1 text-muted text-xs">(edited)</span>
                </WithTooltip>
              ) : null}
            </p>
          )}
          <LocalState item={item} held={held} actions={actions} />
          {help && mine && visible && !item.deleted && mode === "read" ? (
            <HelpLine />
          ) : null}
          {Object.keys(item.reactions).length > 0 ? (
            <Reactions
              item={item}
              you={you}
              canReact={writable && visible}
              onReact={actions.react}
            />
          ) : null}
        </div>
      </div>
      {item.local || item.deleted || mode !== "read" ? null : (
        <Toolbar
          item={item}
          mine={mine}
          visible={visible}
          writable={writable}
          canReply={canReply}
          shown={selected}
          near={pointed || focused}
          you={you}
          actions={actions}
          onEdit={() => setMode("edit")}
          onDone={() => {
            if (selected) onTools(null);
          }}
        />
      )}
    </article>
  );
  if (!menu) return article;
  return (
    <ActionContextMenu target={article} title={messageTitle(item, mine)}>
      <MessageMenu
        item={item}
        mine={mine}
        writable={writable}
        you={you}
        canReact={writable && visible}
        canReply={canReply}
        actions={actions}
        onEdit={() => setMode("edit")}
      />
    </ActionContextMenu>
  );
});

/**
 * What someone wrote, as plain text, with its links clickable: each opens
 * in a new tab, wears the way-out arrow, and says where it goes.
 */
function MessageText({ text }: { text: string }) {
  const pieces = useMemo(() => linkPieces(text), [text]);
  return pieces.map((piece) =>
    piece.href ? (
      <WithTooltip
        key={piece.at}
        label={`Open ${piece.host ?? "the link"} in a new tab`}
      >
        <a
          href={piece.href}
          {...OUTSIDE_TAB}
          // Someone else's link: no ranking credit, and marked as theirs.
          rel="noopener noreferrer nofollow ugc"
          className="text-fg underline decoration-hairline-strong underline-offset-2 [overflow-wrap:anywhere] hover:decoration-fg"
        >
          {piece.text}
          <OutsideArrow className="ml-0.5 inline-block align-[-0.1em]" />
        </a>
      </WithTooltip>
    ) : (
      <Fragment key={piece.at}>{piece.text}</Fragment>
    ),
  );
}

/** A message's link: its room, which scrolls to it. */
function messageLink(item: ChatItem): string {
  return `${window.location.origin}${roomPath(item.room, item.id)}`;
}

/**
 * The quote over a reply (Discord's): a curved line from the reply's
 * initials up to the original's author and one line of their words, muted
 * and small. It's a button that jumps to the original; an original that
 * isn't there to show is words alone.
 */
function ReplyQuote({
  quote,
  onJump,
}: {
  quote: ReplyPreview;
  onJump: (id: ChatMessageId) => void;
}) {
  return (
    <div className="flex h-5 min-w-0 items-center gap-1 text-muted text-xs">
      {/* From the middle of the initials below, up and over to the quote. */}
      <span
        aria-hidden="true"
        data-reply-line=""
        className={cn(
          "ml-4 -translate-x-px h-2.5 w-[25px] shrink-0 self-end border-hairline-strong border-t-2 border-l-2",
          RADIUS.blockTopLeft,
        )}
      />
      {quote.deleted ? (
        <p className="min-w-0 truncate italic">{REPLY_UNAVAILABLE_WORDS}</p>
      ) : (
        <WithTooltip label="Jump to the original message">
          <button
            type="button"
            aria-label={replyQuoteLabel(quote)}
            onClick={() => onJump(quote.id)}
            className="flex min-w-0 items-baseline gap-1.5 text-left transition-colors hover:text-fg max-md:hit"
          >
            <span className="shrink-0 text-fg" data-private="">
              {quote.authorName}
            </span>
            <span className="min-w-0 truncate" data-private="">
              {quote.text}
            </span>
          </button>
        </WithTooltip>
      )}
    </div>
  );
}

/** Copies a message's link, and says so. */
function copyLink(item: ChatItem) {
  void copyText(messageLink(item)).then((copied) => {
    if (copied) showNote("Link copied");
  });
}

/** A message's menus' title, which heads their sheet on a phone. */
function messageTitle(item: ChatItem, mine: boolean): string {
  return mine ? "Your message" : `${item.author.name}'s message`;
}

/**
 * A message's right-click (or long-press) menu: react, as the toolbar's
 * picker does (a phone's long press had no way to), reply, copy its text or
 * a link to it, and edit and delete for your own or report for someone
 * else's.
 */
function MessageMenu({
  item,
  mine,
  writable,
  you,
  canReact,
  canReply,
  actions,
  onEdit,
}: {
  item: ChatItem;
  mine: boolean;
  writable: boolean;
  you: ChatAuthor | null;
  canReact: boolean;
  canReply: boolean;
  actions: MessageActions;
  onEdit: () => void;
}) {
  return (
    <>
      {canReact ? (
        <ActionMenuSub
          label="React"
          icon={<SmilePlus aria-hidden="true" />}
          className="w-[220px]"
        >
          {readFrequentReactions()
            .filter((emoji) => canAddReaction(item.reactions, emoji))
            .slice(0, MENU_REACTIONS)
            .map((emoji) => {
              const yours =
                you !== null &&
                (item.reactions[emoji] ?? []).includes(you.directoryId);
              return (
                <ActionMenuItem
                  key={emoji}
                  hint={yours ? "Yours: choose it to take it back" : undefined}
                  onSelect={() => {
                    actions.react(item, emoji, !yours);
                    if (!yours) noteFrequentReaction(emoji);
                  }}
                >
                  {/* Screen readers say the emoji's name. */}
                  <span className="text-lg leading-none">{emoji}</span>
                </ActionMenuItem>
              );
            })}
        </ActionMenuSub>
      ) : null}
      {canReply ? (
        <ActionMenuItem
          icon={<Reply aria-hidden="true" />}
          onSelect={() => actions.reply(item)}
        >
          Reply
        </ActionMenuItem>
      ) : null}
      <ActionMenuItem
        icon={<Copy aria-hidden="true" />}
        onSelect={() => void copyText(item.text)}
      >
        Copy text
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Link2 aria-hidden="true" />}
        onSelect={() => copyLink(item)}
      >
        Copy link
      </ActionMenuItem>
      {mine && writable && canEdit(item) ? (
        <ActionMenuItem icon={<Pencil aria-hidden="true" />} onSelect={onEdit}>
          Edit
        </ActionMenuItem>
      ) : null}
      <ActionMenuSeparator />
      {mine ? (
        <ActionMenuItem
          variant="destructive"
          icon={<Trash2 aria-hidden="true" />}
          onSelect={() => actions.remove(item)}
        >
          Delete
        </ActionMenuItem>
      ) : (
        <ReportMenu item={item} report={actions.report} />
      )}
    </>
  );
}

/**
 * Whether its author can edit it: not once the owner took it down, nor once
 * reports hid it from the room (new words wouldn't bring it back).
 */
function canEdit(item: ChatItem): boolean {
  const m = item.moderation;
  return !(
    m.state === "removed" ||
    (m.state === "held" && m.reason === "reported")
  );
}

const REASONS = ChatReportReasonSchema.options;

/**
 * Report, as a submenu of abuse reasons (V2 §8.6, abuse only): one choice
 * reports it and hides it for you, with Undo. Nobody reads chat reports
 * (the owner, 2026-12-05), so there's no form and no note.
 */
function ReportMenu({
  item,
  report,
}: {
  item: ChatItem;
  report: MessageActions["report"];
}) {
  return (
    <ActionMenuSub
      label="Report"
      icon={<Flag aria-hidden="true" />}
      className="w-[220px]"
    >
      {REASONS.map((reason) => (
        <ActionMenuItem key={reason} onSelect={() => report(item, reason)}>
          {CHAT_REPORT_REASON_WORDS[reason]}
        </ActionMenuItem>
      ))}
    </ActionMenuSub>
  );
}

/**
 * A send still on its way after this long says so; before it, a message
 * looks sent (an answer usually takes a fraction of a second).
 */
export const SENDING_NOTE_AFTER_MS = 2_000;

/** Whether `after` ms have passed since this mounted with `on` true. */
function useAfter(on: boolean, after: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const timer = setTimeout(() => setLate(true), after);
    return () => clearTimeout(timer);
  }, [on, after]);
  return on && late;
}

/** Slow to send, refused, or (yours only) held or removed: one line under the text. */
function LocalState({
  item,
  held,
  actions,
}: {
  item: ChatItem;
  held: string | null;
  actions: MessageActions;
}) {
  const online = useOnline();
  const slow = useAfter(item.local?.state === "sending", SENDING_NOTE_AFTER_MS);
  if (item.local?.state === "sending")
    return slow || !online ? (
      <p className="text-muted text-xs">
        {online ? "Sending…" : "Sends when you're back online"}
      </p>
    ) : null;
  if (item.local?.state === "failed")
    return (
      <div className="flex flex-wrap items-center gap-x-2 text-xs">
        <span className="text-muted" role="status">
          {chatErrorWords(
            item.local.error ?? "bad-frame",
            null,
            item.local.until ?? null,
          )}
        </span>
        <WithTooltip label="Send it again">
          <Button
            variant="link"
            size="row"
            className="px-0"
            onClick={() => actions.retry(item)}
          >
            Try again
          </Button>
        </WithTooltip>
        <WithTooltip label="Don't send it">
          <Button
            variant="link"
            size="row"
            className="px-0"
            onClick={() => actions.discard(item)}
          >
            Discard
          </Button>
        </WithTooltip>
      </div>
    );
  if (held)
    return (
      <p
        className="flex items-start gap-1.5 font-medium text-xs text-warn"
        data-testid="held-note"
      >
        <EyeOff size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
        {held}
      </p>
    );
  return null;
}

const HELP_LINK =
  "underline decoration-hairline-strong underline-offset-2 transition-colors hover:text-fg hover:decoration-fg";

/**
 * Under your own message that touched on self-harm (~/core/chat help-line):
 * one quiet line saying where to get help, the owner's words (2026-12-05).
 * Only you see it, and it isn't a warning: the message is posted, so it's
 * muted like a message's other notes, with no tint, icon or button.
 * `data-private`: a feedback screenshot paints over it, as it does your
 * words. `aria-live="off"`: the log doesn't read it out as it arrives; the
 * room's own status line does, once (room-view.tsx), and focus stays put.
 */
function HelpLine() {
  return (
    <p
      data-testid="help-line"
      data-private=""
      aria-live="off"
      className="mt-1 text-muted text-xs"
    >
      {HELP_LINE_WORDS.before}
      <WithTooltip label="Open 988lifeline.org in a new tab">
        <a
          href={HELP_LINE_LINKS.lifeline}
          {...OUTSIDE_TAB}
          className={HELP_LINK}
        >
          {HELP_LINE_WORDS.lifeline}
          <OutsideArrow className="ml-0.5 inline-block align-[-0.1em]" />
        </a>
      </WithTooltip>
      {HELP_LINE_WORDS.middle}
      <WithTooltip label="Open counseling.umd.edu in a new tab">
        <a
          href={HELP_LINE_LINKS.counseling}
          {...OUTSIDE_TAB}
          className={HELP_LINK}
        >
          {HELP_LINE_WORDS.counseling}
          <OutsideArrow className="ml-0.5 inline-block align-[-0.1em]" />
        </a>
      </WithTooltip>
      {HELP_LINE_WORDS.after}
    </p>
  );
}

/** "You and 2 others reacted with 👍", for a chip's tooltip. */
function reactedWords(
  emoji: string,
  who: readonly string[],
  you: ChatAuthor | null,
): string {
  const yours = you !== null && who.includes(you.directoryId);
  const others = who.length - (yours ? 1 : 0);
  const people = yours
    ? others === 0
      ? "You"
      : `You and ${others} other${others === 1 ? "" : "s"}`
    : `${who.length} ${who.length === 1 ? "person" : "people"}`;
  return `${people} reacted with ${emoji}`;
}

/**
 * A chip's name for screen readers, which say the emoji's own name: "thumbs
 * up, 3 reactions, you reacted".
 */
function chipLabel(emoji: string, count: number, yours: boolean): string {
  return `${emoji}, ${count} reaction${count === 1 ? "" : "s"}${yours ? ", you reacted" : ""}`;
}

/** A reaction: the kit's chip at 24px, its count in the check's place. */
const CHIP = cn(
  "tnum flex h-6 items-center justify-center gap-1 border px-2 text-xs transition-colors",
  CHIP_TOUCH,
  RADIUS.control,
);

/**
 * Reactions under a message (PRODUCT-MODEL §6.2): a chip for each emoji
 * with its count, in the order they were first used, wrapping. Yours is
 * filled; a click toggles yours. The last chip, "Add reaction", shows with
 * the row's other actions.
 */
function Reactions({
  item,
  you,
  canReact,
  onReact,
}: {
  item: ChatItem;
  you: ChatAuthor | null;
  canReact: boolean;
  onReact: MessageActions["react"];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("mt-1 mb-0.5 flex flex-wrap gap-x-1", CHIP_ROWS)}>
      {Object.entries(item.reactions).map(([emoji, who]) => {
        if (!who) return null;
        const yours = you !== null && who.includes(you.directoryId);
        return (
          <WithTooltip key={emoji} label={reactedWords(emoji, who, you)}>
            <button
              type="button"
              aria-pressed={yours}
              aria-label={chipLabel(emoji, who.length, yours)}
              disabled={!canReact}
              onClick={() => onReact(item, emoji, !yours)}
              className={cn(CHIP, yours ? CHIP_SELECTED : CHIP_UNSELECTED)}
            >
              <span aria-hidden="true" className="text-sm leading-none">
                {emoji}
              </span>
              {who.length}
            </button>
          </WithTooltip>
        );
      })}
      {canReact ? (
        <ReactionPicker
          item={item}
          you={you}
          onReact={onReact}
          open={open}
          setOpen={setOpen}
          trigger="chip"
        />
      ) : null}
    </div>
  );
}

/**
 * The React control and its picker: a popover on a desktop, a sheet on a
 * phone. From the message's toolbar, or as the chip after its reactions.
 * Choosing an emoji you reacted with takes yours back.
 */
function ReactionPicker({
  item,
  you,
  onReact,
  open,
  setOpen,
  trigger,
}: {
  item: ChatItem;
  you: ChatAuthor | null;
  onReact: MessageActions["react"];
  open: boolean;
  setOpen: (open: boolean) => void;
  trigger: "toolbar" | "chip";
}) {
  const phone = useIsMobile();
  // Once opened, a phone's sheet stays mounted so it can slide away.
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  const label = trigger === "chip" ? "Add reaction" : "React";
  const pick = (emoji: string) => {
    const yours =
      you !== null && (item.reactions[emoji] ?? []).includes(you.directoryId);
    onReact(item, emoji, !yours);
    if (!yours) noteFrequentReaction(emoji);
    setOpen(false);
  };
  const preload = () => void PickerBody.preload();
  const button =
    trigger === "chip" ? (
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={preload}
        onPointerDown={preload}
        onClick={phone ? () => setOpen(!open) : undefined}
        className={cn(
          CHIP,
          CHIP_UNSELECTED,
          "pointer-fine:opacity-0 pointer-fine:focus-visible:opacity-100 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 pointer-fine:aria-expanded:opacity-100",
        )}
      >
        <SmilePlus size={14} aria-hidden="true" />
      </button>
    ) : (
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={preload}
        onPointerDown={preload}
        onClick={phone ? () => setOpen(!open) : undefined}
      >
        <SmilePlus />
      </Button>
    );
  const picker = {
    reactions: item.reactions,
    you: you?.directoryId ?? null,
    onPick: pick,
  };
  if (phone)
    return (
      <>
        <WithTooltip label={label}>{button}</WithTooltip>
        {open || opened ? (
          <PickerSheet open={open} onOpenChange={setOpen} {...picker} />
        ) : null}
      </>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <WithTooltip label={label}>
        <PopoverTrigger render={button} />
      </WithTooltip>
      <PopoverContent
        align="end"
        aria-label="Add a reaction"
        // Eight 32px emoji and the scroll's own edge, in 4px of padding.
        className="w-68 p-1"
      >
        <PickerBody {...picker} />
      </PopoverContent>
    </Popover>
  );
}

function Toolbar({
  item,
  mine,
  visible,
  writable,
  canReply,
  shown,
  near,
  you,
  actions,
  onEdit,
  onDone,
}: {
  item: ChatItem;
  mine: boolean;
  visible: boolean;
  writable: boolean;
  canReply: boolean;
  shown: boolean;
  /** The pointer or focus is in its message, which is when it shows. */
  near: boolean;
  you: ChatAuthor | null;
  actions: MessageActions;
  onEdit: () => void;
  /** A menu or the picker it opened has closed: a tap's tools go away. */
  onDone: () => void;
}) {
  // Open menus keep the toolbar up: they're anchored to it.
  const [menuOpen, setMenuOpenState] = useState(false);
  const [pickerOpen, setPickerOpenState] = useState(false);
  const setMenuOpen = (open: boolean) => {
    setMenuOpenState(open);
    if (!open) onDone();
  };
  const setPickerOpen = (open: boolean) => {
    setPickerOpenState(open);
    if (!open) onDone();
  };
  // Edit puts a field in the message's place, which takes focus.
  const toField = useRef(false);
  const handOff = (run: () => void) => () => {
    toField.current = true;
    run();
  };
  return (
    <div
      className={cn(
        // Floats over the message's corner on a desktop. A phone's tap opens
        // it under the message instead, where it covers nothing (the name
        // and time would sit under it on a narrow screen).
        "isolate z-10 w-fit items-center bg-popover p-1 shadow-offset ring-1 ring-hairline max-md:mt-1 max-md:ml-auto max-md:relative md:absolute md:-top-3.5 md:right-2",
        RADIUS.container,
        shown || menuOpen || pickerOpen
          ? "flex"
          : // On a phone it takes a line, so pressing something in the message
            // (the quote over a reply) can't open it: the press would miss
            // what it moved. A tap on the message does, or a keyboard.
            "hidden group-focus-visible-in:flex md:group-focus-within:flex md:group-hover:flex",
      )}
    >
      {/* One for the message you're at, not one listening in every message. */}
      {near || shown || menuOpen || pickerOpen ? <GlideFill /> : null}
      {writable && visible ? (
        <ReactionPicker
          item={item}
          you={you}
          onReact={actions.react}
          open={pickerOpen}
          setOpen={setPickerOpen}
          trigger="toolbar"
        />
      ) : null}
      {canReply ? (
        <WithTooltip label="Reply">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Reply"
            onClick={() => actions.reply(item)}
          >
            <Reply />
          </Button>
        </WithTooltip>
      ) : null}
      <ActionMenu
        title={messageTitle(item, mine)}
        tooltip="More"
        align="end"
        open={menuOpen}
        onOpenChange={setMenuOpen}
        finalFocus={() => {
          const sent = toField.current;
          toField.current = false;
          return sent ? false : null;
        }}
        trigger={
          <Button variant="ghost" size="icon-xs" aria-label="More">
            <Ellipsis />
          </Button>
        }
      >
        <ActionMenuItem
          icon={<Copy aria-hidden="true" />}
          onSelect={() => void copyText(item.text)}
        >
          Copy text
        </ActionMenuItem>
        <ActionMenuItem
          icon={<Link2 aria-hidden="true" />}
          onSelect={() => copyLink(item)}
        >
          Copy link
        </ActionMenuItem>
        {mine && writable && canEdit(item) ? (
          <ActionMenuItem
            icon={<Pencil aria-hidden="true" />}
            onSelect={handOff(onEdit)}
          >
            Edit
          </ActionMenuItem>
        ) : null}
        <ActionMenuSeparator />
        {mine ? (
          <ActionMenuItem
            variant="destructive"
            icon={<Trash2 aria-hidden="true" />}
            onSelect={() => actions.remove(item)}
          >
            Delete
          </ActionMenuItem>
        ) : (
          <ReportMenu item={item} report={actions.report} />
        )}
      </ActionMenu>
    </div>
  );
}

function EditBox({
  text,
  onSave,
  onCancel,
}: {
  text: string;
  onSave: (text: string, signal: AbortSignal) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(text);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  /** The save on its way, for Cancel to take back: this box's own, not Undo's. */
  const saving = useRef<AbortController>(null);
  const cancel = () => {
    saving.current?.abort();
    onCancel();
  };
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  // The words are gone on from their end: a phone put the caret before them.
  useEffect(() => {
    const el = field.current;
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const save = async () => {
    const trimmed = draft.trim();
    if (!saysSomething(trimmed) || busy) return;
    // Nothing changed, so there's nothing to call edited.
    if (trimmed === text) return cancel();
    setBusy(true);
    saving.current = new AbortController();
    await onSave(trimmed, saving.current.signal);
    setBusy(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      cancel();
    } else if (e.key === "Enter" && !e.shiftKey && !isComposing(e)) {
      e.preventDefault();
      void save();
    }
  };
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <label htmlFor={id} className="sr-only">
        Edit your message
      </label>
      <WithTooltip label="Shift+Enter starts a new line. Esc stops editing.">
        <Textarea
          id={id}
          ref={field}
          autoFocus
          value={draft}
          maxLength={CHAT_TEXT_MAX}
          rows={Math.min(6, draft.split("\n").length + 1)}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          // The message's own size, so editing it doesn't resize its words.
          className="resize-none text-base leading-6"
        />
      </WithTooltip>
      <div className="flex flex-wrap items-center gap-2">
        <WithTooltip label="Save the edit" shortcut="↵">
          <Button
            size="sm"
            disabled={!saysSomething(draft)}
            busy={busy}
            onClick={() => void save()}
          >
            Save
          </Button>
        </WithTooltip>
        <WithTooltip label="Keep it as it was" shortcut="Esc">
          <Button variant="ghost" size="sm" onClick={cancel}>
            Cancel
          </Button>
        </WithTooltip>
        {busy && !online ? (
          <p role="status" className="text-muted text-xs">
            Saves when you're back online
          </p>
        ) : null}
      </div>
    </div>
  );
}
