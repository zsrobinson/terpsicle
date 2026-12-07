import { cn } from "cn";
import {
  Check,
  CircleHelp,
  Copy,
  Ellipsis,
  Eye,
  EyeOff,
  Flag,
  Laugh,
  Link2,
  type LucideIcon,
  Pencil,
  Reply,
  SmilePlus,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import {
  Fragment,
  type KeyboardEvent,
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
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
  REACTION_WORDS,
  roomPath,
  threadWords,
  whenWords,
} from "~/core/chat";
import {
  CHAT_TEXT_MAX,
  type ChatAuthor,
  type ChatReportReason,
  ChatReportReasonSchema,
  REACTIONS,
  type Reaction,
} from "~/core/schema";
import { Avatar } from "~/features/auth/avatar";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
  ActionMenuSub,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { Textarea } from "~/ui/input";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { WithTooltip } from "~/ui/tooltip";
import { showNote } from "./undo";

// One message (V2.md §8.6): the author's name and initials, the text as
// plain text (never HTML), reactions, the thread under it, and what only its
// author sees. A message that wasn't posted is tinted yellow (the warn
// tokens) with one plain line saying why, so it's clear at a glance (the
// owner, 2026-09-28), and never red. A message still being checked looks
// sent (the owner, 2026-09-27). Hover, focus or a tap shows its actions; a
// right click, or a long press on a phone, opens them as the kit's context
// menu (the owner, 2026-09-29). Report is a submenu of reasons: one choice
// hides the message for you, with Undo (nobody reads reports, 2026-12-05).
// Under your own message that touched on self-harm, the help line: one
// quiet line saying where to get help, for you alone (the owner, 2026-12-05).

export const REACTION_ICONS: Readonly<Record<Reaction, LucideIcon>> = {
  thumbs: ThumbsUp,
  check: Check,
  eyes: Eye,
  laugh: Laugh,
  question: CircleHelp,
};

export interface MessageActions {
  openThread: (item: ChatItem) => void;
  edit: (item: ChatItem, text: string) => Promise<boolean>;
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
  inThread,
  writable,
  help = false,
  actions,
}: {
  item: ChatItem;
  you: ChatAuthor | null;
  now: number;
  /** First of a run by one person: name, initials and time. */
  showHeader: boolean;
  /** In a thread view: replies have no thread of their own. */
  inThread: boolean;
  writable: boolean;
  /** The help line goes under it (yours, and up). */
  help?: boolean;
  actions: MessageActions;
}) {
  const [selected, setSelected] = useState(false);
  const [mode, setMode] = useState<"read" | "edit">("read");
  const mine = you !== null && item.author.directoryId === you.directoryId;
  const visible = item.moderation.state === "visible" && !item.local;
  const held = mine && !item.local ? heldWords(item.moderation) : null;
  const nowIso = new Date(now).toISOString();
  const when = whenWords(item.createdAt, nowIso);

  const menu = !item.local && !item.deleted && mode === "read";
  const article = (
    <article
      aria-label={`${item.author.name}, ${when}`}
      data-message-id={item.id}
      onPointerUp={(e) => {
        // A tap on a phone shows the message's actions; so does a long press.
        if (e.pointerType !== "touch") return;
        if (
          (e.target as HTMLElement).closest("button, a, textarea, input, label")
        )
          return;
        setSelected((was) => !was);
      }}
      data-held={held !== null ? "" : undefined}
      className={cn(
        "group relative flex gap-3 px-4 transition-colors",
        showHeader ? "pt-2 pb-1" : "py-0.5",
        held !== null
          ? // Only you see it: tinted, with a warn edge, in both themes.
            "bg-warn-soft"
          : cn(
              // Lit while its ⋯ menu, reaction picker or right-click menu
              // is open.
              "hover:bg-hover menu-open:bg-hover",
              selected && "bg-hover",
            ),
      )}
    >
      {held !== null ? (
        <span
          aria-hidden="true"
          data-held-edge=""
          className="absolute inset-y-0 left-0 w-0.5 bg-warn"
        />
      ) : null}
      <div className="w-8 shrink-0 pt-0.5">
        {showHeader ? <Avatar name={item.author.name} size="md" /> : null}
      </div>
      <div className="min-w-0 flex-1">
        {showHeader ? (
          <div className="flex items-baseline gap-2">
            <span className="truncate font-semibold" data-private="">
              {item.author.name}
            </span>
            <WithTooltip label={new Date(item.createdAt).toLocaleString()}>
              <time
                dateTime={item.createdAt}
                className="tnum shrink-0 text-muted text-xs"
              >
                {clockWords(item.createdAt)}
              </time>
            </WithTooltip>
          </div>
        ) : null}
        {item.deleted ? (
          <p data-message-body="" className="text-muted italic">
            {DELETED_MESSAGE_WORDS}
          </p>
        ) : mode === "edit" ? (
          <EditBox
            text={item.text}
            onCancel={() => setMode("read")}
            onSave={async (text) => {
              if (await actions.edit(item, text)) setMode("read");
            }}
          />
        ) : (
          <p
            data-message-body=""
            // A classmate's words: boxed out of feedback screenshots.
            data-private=""
            className={cn(
              // A readable measure on a wide screen.
              "max-w-[72ch] whitespace-pre-wrap break-words",
              item.local?.state === "failed" && "text-muted",
            )}
          >
            <MessageText text={item.text} />
            {item.editedAt ? (
              <WithTooltip label={`Edited ${whenWords(item.editedAt, nowIso)}`}>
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
        {!inThread && item.thread ? (
          <WithTooltip label="Open the thread">
            <button
              type="button"
              onClick={() => actions.openThread(item)}
              // On a phone the 44px target grows downward, so the words stay
              // by their message, not halfway to the next.
              className="mt-1 flex items-center gap-1.5 text-xs font-medium text-fg underline-offset-2 hover:underline max-md:min-h-11 max-md:items-start max-md:pt-1"
            >
              <Reply size={13} aria-hidden="true" className="text-muted" />
              {threadWords(item.thread, nowIso)}
            </button>
          </WithTooltip>
        ) : null}
      </div>
      {item.local || item.deleted || mode !== "read" ? null : (
        <Toolbar
          item={item}
          mine={mine}
          visible={visible}
          writable={writable}
          inThread={inThread}
          shown={selected}
          you={you}
          actions={actions}
          onEdit={() => setMode("edit")}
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
        canReply={writable && visible && !inThread && item.replyTo === null}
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

/** A message's link, its thread's link if it's a reply (which opens it). */
function messageLink(item: ChatItem): string {
  return `${window.location.origin}${roomPath(item.room, item.replyTo ?? item.id)}`;
}

/** Copies a message's link, and says so. */
function copyLink(item: ChatItem) {
  void navigator.clipboard?.writeText(messageLink(item));
  showNote("Link copied");
}

/** A message's menus' title, which heads their sheet on a phone. */
function messageTitle(item: ChatItem, mine: boolean): string {
  return mine ? "Your message" : `${item.author.name}'s message`;
}

/**
 * A message's right-click (or long-press) menu: react, as the toolbar's
 * picker does (a phone's long press had no way to), reply in a thread, copy
 * its text or a link to it (its thread's link, which opens it), and edit
 * and delete for your own or report for someone else's.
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
          {REACTIONS.map((reaction) => {
            const Icon = REACTION_ICONS[reaction];
            const yours =
              you !== null &&
              (item.reactions[reaction] ?? []).includes(you.directoryId);
            return (
              <ActionMenuItem
                key={reaction}
                icon={<Icon aria-hidden="true" />}
                hint={yours ? "Yours: choose it to take it back" : undefined}
                onSelect={() => actions.react(item, reaction, !yours)}
              >
                {REACTION_WORDS[reaction]}
              </ActionMenuItem>
            );
          })}
        </ActionMenuSub>
      ) : null}
      {canReply ? (
        <ActionMenuItem
          icon={<Reply aria-hidden="true" />}
          onSelect={() => actions.openThread(item)}
        >
          Reply in a thread
        </ActionMenuItem>
      ) : null}
      <ActionMenuItem
        icon={<Copy aria-hidden="true" />}
        onSelect={() => void navigator.clipboard?.writeText(item.text)}
      >
        Copy text
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Link2 aria-hidden="true" />}
        onSelect={() => copyLink(item)}
      >
        Copy link
      </ActionMenuItem>
      <ActionMenuSeparator />
      {mine && writable && canEdit(item) ? (
        <ActionMenuItem icon={<Pencil aria-hidden="true" />} onSelect={onEdit}>
          Edit
        </ActionMenuItem>
      ) : null}
      {mine ? (
        <ActionMenuItem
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
  const slow = useAfter(item.local?.state === "sending", SENDING_NOTE_AFTER_MS);
  if (item.local?.state === "sending")
    return slow ? <p className="text-muted text-xs">Sending…</p> : null;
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
      className="mt-1 max-w-[72ch] text-muted text-xs"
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

function reactedWords(
  reaction: Reaction,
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
  return `${REACTION_WORDS[reaction]}: ${people}`;
}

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
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {REACTIONS.map((reaction) => {
        const who = item.reactions[reaction];
        if (!who) return null;
        const Icon = REACTION_ICONS[reaction];
        const yours = you !== null && who.includes(you.directoryId);
        return (
          <WithTooltip key={reaction} label={reactedWords(reaction, who, you)}>
            <button
              type="button"
              aria-pressed={yours}
              aria-label={reactedWords(reaction, who, you)}
              disabled={!canReact}
              onClick={() => onReact(item, reaction, !yours)}
              className={cn(
                "tnum flex h-6 items-center gap-1 border px-2 text-xs transition-colors max-md:h-11 max-md:px-3",
                yours
                  ? "border-fg bg-accent-soft text-fg"
                  : "border-hairline-strong text-muted hover:bg-hover",
              )}
            >
              <Icon size={12} aria-hidden="true" />
              {who.length}
            </button>
          </WithTooltip>
        );
      })}
    </div>
  );
}

function ReactionPicker({
  item,
  you,
  onReact,
  open,
  setOpen,
}: {
  item: ChatItem;
  you: ChatAuthor | null;
  onReact: MessageActions["react"];
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <WithTooltip label="React">
        <PopoverTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label="React" />}
        >
          <SmilePlus />
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent align="end" className="flex w-auto gap-1 p-1">
        {REACTIONS.map((reaction) => {
          const Icon = REACTION_ICONS[reaction];
          const yours =
            you !== null &&
            (item.reactions[reaction] ?? []).includes(you.directoryId);
          return (
            <WithTooltip key={reaction} label={REACTION_WORDS[reaction]}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={REACTION_WORDS[reaction]}
                aria-pressed={yours}
                className="aria-pressed:bg-accent-soft"
                onClick={() => {
                  onReact(item, reaction, !yours);
                  setOpen(false);
                }}
              >
                <Icon />
              </Button>
            </WithTooltip>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

function Toolbar({
  item,
  mine,
  visible,
  writable,
  inThread,
  shown,
  you,
  actions,
  onEdit,
}: {
  item: ChatItem;
  mine: boolean;
  visible: boolean;
  writable: boolean;
  inThread: boolean;
  shown: boolean;
  you: ChatAuthor | null;
  actions: MessageActions;
  onEdit: () => void;
}) {
  // Open menus keep the toolbar up: they're anchored to it.
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Edit puts a field in the message's place, which takes focus.
  const toField = useRef(false);
  const handOff = (run: () => void) => () => {
    toField.current = true;
    run();
  };
  const canReply = writable && visible && !inThread && item.replyTo === null;
  return (
    <div
      className={cn(
        "absolute -top-3 right-4 z-10 items-center rounded-xl border border-keyline bg-raised shadow-offset",
        shown || menuOpen || pickerOpen
          ? "flex"
          : "hidden group-focus-within:flex group-hover:flex",
      )}
    >
      {writable && visible ? (
        <ReactionPicker
          item={item}
          you={you}
          onReact={actions.react}
          open={pickerOpen}
          setOpen={setPickerOpen}
        />
      ) : null}
      {canReply ? (
        <WithTooltip label="Reply in a thread">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Reply in a thread"
            onClick={() => actions.openThread(item)}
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
          <Button variant="ghost" size="icon-sm" aria-label="More">
            <Ellipsis />
          </Button>
        }
      >
        <ActionMenuItem
          icon={<Copy aria-hidden="true" />}
          onSelect={() => void navigator.clipboard?.writeText(item.text)}
        >
          Copy text
        </ActionMenuItem>
        <ActionMenuItem
          icon={<Link2 aria-hidden="true" />}
          onSelect={() => copyLink(item)}
        >
          Copy link
        </ActionMenuItem>
        <ActionMenuSeparator />
        {mine && writable && canEdit(item) ? (
          <ActionMenuItem
            icon={<Pencil aria-hidden="true" />}
            onSelect={handOff(onEdit)}
          >
            Edit
          </ActionMenuItem>
        ) : null}
        {mine ? (
          <ActionMenuItem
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
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(text);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const save = async () => {
    const trimmed = draft.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    await onSave(trimmed);
    setBusy(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onCancel();
    } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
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
          autoFocus
          value={draft}
          maxLength={CHAT_TEXT_MAX}
          rows={Math.min(6, draft.split("\n").length + 1)}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          className="resize-none"
        />
      </WithTooltip>
      <div className="flex gap-2">
        <WithTooltip label="Save the edit" shortcut="↵">
          <Button
            size="sm"
            disabled={busy || !draft.trim()}
            onClick={() => void save()}
          >
            Save
          </Button>
        </WithTooltip>
        <WithTooltip label="Keep it as it was" shortcut="Esc">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        </WithTooltip>
      </div>
    </div>
  );
}
