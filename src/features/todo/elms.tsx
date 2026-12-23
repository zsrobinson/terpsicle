import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  CalendarSync,
  CalendarX,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import { SYNC_SLOT_CLASS, SyncSlotFace } from "~/components/workbench/status";
import type { TodoFeedState } from "~/core/schema";
import { feedWords } from "~/core/todo";
import { relativeWords } from "~/core/words";
import { useIsMobile } from "~/hooks/use-media-query";
import { Button } from "~/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { WithTooltip } from "~/ui/tooltip";
import { ConnectForm, ConnectSteps } from "./connect-form";
import { TODO_CONNECT_PATH } from "./todo-bar";
import { syncTodoNow } from "./todo-mutations";
import type { TodoPhase } from "./todo-queries";
import { useElmsSync, useOnline, useTodoList } from "./use-todo";
import { openElmsSettings, useTodoWorkbench } from "./workbench-store";

// Todo's sync, in the family bar (the owner, 2026-09-29): "ELMS synced 3
// minutes ago" under the week's dates, and the bar's sync slot
// (~/components/workbench/status), where Schedule and Plan show plan sync.
// Todo syncs two ways, with ELMS and with our own server (your tasks and
// checks), so the slot's popover (a sheet on a phone) says when each last
// synced, has Sync now, and takes a new ELMS link, or the first one. Its
// glyph is a calendar, for the ELMS feed it shows the state of: the cloud
// means your plans with your account, and nothing else.

/** A link in words; on phones a 48px row of its own, as a menu's are. */
const TEXT_LINK =
  "text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg max-md:inline-block max-md:py-4";

const TOO_SOON =
  "We asked ELMS in the last 5 minutes. Try again in a few minutes.";
/** Sync now's answer when ELMS failed but didn't say how. */
const NO_ANSWER = "ELMS didn't answer. We'll keep trying.";
/** Sync now's answer when our own server didn't answer. */
const NO_SERVER =
  "We couldn't reach Terpsicle. Check your connection and try again.";

/** The slot's name and word, and its popover's name. */
export const SYNC_NAME = "Sync";

/** How Todo's sync is doing, for the bar's line and its slot. */
type SyncState =
  | "loading"
  | "failed"
  | "syncing"
  | "none"
  | "broken"
  | "stale"
  | "ok";

/**
 * How it reads: `line` in full ("ELMS last synced 3 hours ago"), and
 * `short` for a phone's bar, where the full line would cut off the one
 * thing that matters, how long ago ("Synced 3 hours ago"; the glyph says
 * it's stale).
 */
interface SyncWords {
  state: SyncState;
  line: string;
  short: string;
  /**
   * Its fewest words, no wider than `TINY_WIDEST` (./todo-bar): what the bar's line
   * says where neither form fits, so a line the bar holds room for always
   * shows (review round 19: a held line drawn unseen set the dates 8px
   * off the bar's centre line, and dropping it moved them as it loaded).
   */
  tiny: string;
}

function useSyncState(now: number, phase: TodoPhase): SyncWords {
  const ready = phase === "ready";
  const online = useOnline();
  const words = syncState(now, ready, useElmsSync());
  // Offline, the save dot says so (docs/PRODUCT-MODEL.md §6.1): ELMS's line
  // keeps the time it last read, a stale fact's time, and its glyph says
  // it's stale. With nothing read yet, the deadlines need a connection.
  if (online && phase === "failed")
    return {
      state: "failed",
      line: "Your deadlines didn't load",
      short: "Didn't load",
      tiny: "Didn't load",
    };
  if (online) return words;
  if (!ready)
    return {
      state: "loading",
      line: "Your deadlines need a connection",
      short: "Needs a connection",
      tiny: "Can't load",
    };
  // The save dot says it's offline; the line, that what it shows is old.
  return { ...words, state: "stale", tiny: "Out of date" };
}

function syncState(
  now: number,
  ready: boolean,
  { feed, busy }: { feed: TodoFeedState | null; busy: boolean },
): SyncWords {
  const words = feedWords(feed, now);
  const same = (state: SyncState, line: string, tiny: string) => ({
    state,
    line,
    short: line,
    tiny,
  });
  // A phone's line while it loads is no wider than its settled one, so it
  // shows wherever a settled line will (review round 19: "Loading your
  // deadlines…" didn't fit at 390, its room held unseen, the dates 8px off
  // the bar's centre line).
  if (!ready)
    return {
      state: "loading",
      line: "Loading your deadlines…",
      short: "Loading…",
      tiny: "Loading…",
    };
  if (busy) return same("syncing", "Syncing ELMS…", "Syncing…");
  if (!feed) return same("none", "ELMS isn't connected", "Not connected");
  if (feed.status === "broken")
    return {
      state: "broken",
      line: "ELMS stopped sharing your calendar",
      short: "ELMS stopped sharing",
      tiny: "Not sharing",
    };
  const ago =
    feed.lastSuccessAt === null
      ? null
      : `Synced ${relativeWords(feed.lastSuccessAt, now)}`;
  // The last read stays in view, "last synced", so stale is never silent,
  // a phone's short line too: "Synced 3 hours ago" read as healthy.
  if (words.stale)
    return {
      state: "stale",
      line: words.synced ?? "ELMS hasn't synced yet",
      short:
        feed.lastSuccessAt === null
          ? "Not synced yet"
          : `Last synced ${relativeWords(feed.lastSuccessAt, now)}`,
      tiny: "Out of date",
    };
  return {
    state: "ok",
    line: words.synced ?? "ELMS is connected",
    short: ago ?? "ELMS is connected",
    tiny: ago ? "Synced" : "Connected",
  };
}

/**
 * The bar's line as a screen reader hears it: once ELMS's state moves (it
 * connects, stops sharing, goes stale or offline, or comes back), never as
 * the clock takes "3 minutes ago" to "4", and not as the page opens.
 */
function useSpokenSync(state: SyncState, line: string): string {
  const [said, setSaid] = useState<{ state: SyncState | null; words: string }>({
    state: null,
    words: "",
  });
  // Loading and syncing pass through on the way to an answer.
  const settled = state !== "loading" && state !== "syncing";
  if (settled && said.state !== state)
    setSaid({ state, words: said.state === null ? "" : line });
  return said.words;
}

/** The bar's line under the week: "ELMS synced 3 minutes ago". */
export function SyncLine({ now, phase }: { now: number; phase: TodoPhase }) {
  const { state, line, short, tiny } = useSyncState(now, phase);
  const mobile = useIsMobile();
  const spoken = useSpokenSync(state, line);
  return (
    <>
      {/* Its words, laid out unseen where the bar draws its fewest
          (`data-line=tiny`), so the bar can still measure them. */}
      <span
        data-line-words=""
        className="tnum truncate [[data-line=tiny]_&]:invisible [[data-line=tiny]_&]:absolute"
      >
        {mobile ? short : line}
      </span>
      <span
        aria-hidden="true"
        className="tnum hidden [[data-line=tiny]_&]:inline"
      >
        {tiny}
      </span>
      <span role="status" className="sr-only">
        {spoken}
      </span>
    </>
  );
}

const ICONS: Record<SyncState, typeof CalendarCheck> = {
  loading: CalendarSync,
  failed: CalendarClock,
  syncing: CalendarSync,
  none: CalendarOff,
  broken: CalendarX,
  stale: CalendarClock,
  ok: CalendarCheck,
};

/** Sync now, with what ELMS last said. */
function SyncNow({ now }: { now: number }) {
  const client = useQueryClient();
  const { busy, note, feed } = useElmsSync();
  const problem = feedWords(feed, now).problem;
  // What the last ask said, once you've asked: opening the page asks too,
  // and "we asked in the last 5 minutes" beside a button you haven't
  // pressed reads as a contradiction.
  const [pressed, setPressed] = useState(false);
  const shown =
    note && pressed
      ? note === "too-soon"
        ? TOO_SOON
        : note === "no-server"
          ? NO_SERVER
          : (problem ?? NO_ANSWER)
      : null;
  return (
    <>
      <WithTooltip label="Read ELMS and your account's tasks again now">
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={busy}
          onClick={() => {
            setPressed(true);
            void syncTodoNow(client);
          }}
        >
          <RefreshCw
            aria-hidden="true"
            className={cn(
              "size-3.5",
              busy && "animate-spin motion-reduce:animate-none",
            )}
          />
          {busy ? "Syncing…" : "Sync now"}
        </Button>
      </WithTooltip>
      {/* Always there, so a screen reader hears the try and its answer;
          shown only when the answer is a problem (the rows above say a
          sync that worked). */}
      <p
        role="status"
        className={cn(
          "emph-secondary basis-full text-xs",
          (busy || !shown) && "sr-only",
        )}
      >
        {!pressed ? "" : busy ? "Syncing…" : (shown ?? "Synced just now.")}
      </p>
    </>
  );
}

/** One of the two syncs: what it is, and when it last synced. */
function SyncRow({ name, words }: { name: string; words: string }) {
  return (
    <p className="flex items-baseline gap-2">
      <span className="emph-label w-24 shrink-0">{name}</span>
      <span className="emph-secondary min-w-0">{words}</span>
    </p>
  );
}

/** The popover's body: each sync, Sync now, and ELMS's link. */
function SyncSettings({
  hasFileItems,
  now,
  onDone,
}: {
  hasFileItems: boolean;
  now: number;
  onDone: () => void;
}) {
  const { feed, note } = useElmsSync();
  const { listedAt } = useTodoList();
  const [changing, setChanging] = useState(false);
  const words = feedWords(feed, now);
  const ours =
    listedAt === null
      ? "Not read yet"
      : `Up to date ${relativeWords(listedAt, now)}`;
  const manage = (
    <WithTooltip label="Disconnect ELMS, or add a calendar file">
      <Link to={TODO_CONNECT_PATH} className={TEXT_LINK}>
        {feed ? "Disconnect or add a file" : "Add a calendar file instead"}
      </Link>
    </WithTooltip>
  );
  // Nothing to sync but your own tasks, which sync by themselves: connecting
  // is the one thing to do here.
  if (!feed)
    return (
      <div className="flex flex-col gap-3 text-xs">
        <p className="emph-secondary">
          {hasFileItems
            ? "Some deadlines came from a file. Connect ELMS to keep them up to date."
            : "Your assignments and quizzes show up on their due dates, and stay up to date."}
        </p>
        <ConnectSteps />
        <ConnectForm onConnected={onDone} />
        <p>{manage}</p>
      </div>
    );
  // ELMS stopped sharing: the fix first, said once (the bar and the week
  // already say what happened).
  if (feed.status === "broken")
    return (
      <div className="flex flex-col gap-3 text-xs">
        <p className="emph-label">{words.problem}</p>
        <ConnectSteps />
        <ConnectForm submitLabel="Save the new link" onConnected={onDone} />
        <div className="flex flex-col gap-1 border-hairline border-t pt-3">
          <SyncRow name="Your tasks" words={ours} />
          <p className="pt-1">{manage}</p>
        </div>
      </div>
    );
  const elms = words.synced
    ? `${words.stale ? "Last synced" : "Synced"} ${relativeWords(feed.lastSuccessAt ?? now, now)}`
    : "Connected. We haven't read it yet.";
  return (
    <div className="flex flex-col gap-3 text-xs">
      {/* Not a live region: its "3 minutes ago" moves with the clock.
          Sync now says what a press did. */}
      <div className="flex flex-col gap-1">
        <SyncRow name="ELMS" words={elms} />
        <SyncRow name="Your tasks" words={ours} />
        {/* Sync now's answer says it when the try it made failed. */}
        {words.problem && note !== "failed" ? (
          <p className="emph-secondary pt-1">{words.problem}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <SyncNow now={now} />
      </div>
      {/* The link's two ways on: on phones, 48px rows one under the other,
          as a menu's are. */}
      <div className="flex flex-col gap-2 border-hairline border-t pt-3 max-md:gap-0 max-md:pt-0">
        {changing ? (
          <>
            <p className="emph-secondary">
              Reset your link in ELMS? Paste the new one here.
            </p>
            <ConnectForm
              autoFocus
              submitLabel="Save the new link"
              onConnected={onDone}
            />
          </>
        ) : (
          <WithTooltip label="Reset your link in ELMS? Paste the new one">
            <button
              type="button"
              className={cn(TEXT_LINK, "self-start")}
              onClick={() => setChanging(true)}
            >
              Paste a new ELMS link
            </button>
          </WithTooltip>
        )}
        <p>{manage}</p>
      </div>
    </div>
  );
}

/**
 * The bar's sync slot, as Schedule's and Plan's (a glyph, then "Sync" from
 * 1280px), and what it opens: a popover on a desktop; on a phone the page's
 * sheet (`SyncSheet`).
 */
export function TodoSyncButton({
  hasFileItems,
  now,
  phase,
}: {
  hasFileItems: boolean;
  now: number;
  /** How the week on screen is doing. */
  phase: TodoPhase;
}) {
  const open = useTodoWorkbench((s) => s.elmsOpen);
  const mobile = useIsMobile();
  const { state, line } = useSyncState(now, phase);
  const Icon = ICONS[state];
  const trigger = (
    <button
      type="button"
      aria-expanded={open}
      data-todo-sync={state}
      onClick={mobile ? () => openElmsSettings(true) : undefined}
      className={SYNC_SLOT_CLASS}
    >
      <SyncSlotFace
        icon={<Icon size={15} strokeWidth={1.75} aria-hidden="true" />}
        word={SYNC_NAME}
      />
    </button>
  );
  const tooltip = `${line}. Sync ELMS and your tasks, or change the ELMS link`;
  if (mobile) return <WithTooltip label={tooltip}>{trigger}</WithTooltip>;
  return (
    <Popover open={open} onOpenChange={openElmsSettings}>
      <WithTooltip label={tooltip} side="bottom">
        <PopoverTrigger render={trigger} />
      </WithTooltip>
      <PopoverContent
        side="bottom"
        align="end"
        role="dialog"
        aria-label={SYNC_NAME}
        className="w-80"
      >
        <p className="emph-heading mb-2 text-sm">{SYNC_NAME}</p>
        <SyncSettings
          hasFileItems={hasFileItems}
          now={now}
          onDone={() => openElmsSettings(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * The sync slot's place while the account answers, where this browser was
 * last signed in (the head script's mark, ~/lib/boot-hints): unseen, the
 * slot's own glyph and word, so nothing beside it moves when it arrives.
 */
export function TodoSyncPlaceholder() {
  const Icon = ICONS.loading;
  return (
    <span
      aria-hidden="true"
      // A phone's 44px, as the button is (styles.css, "Touch targets").
      data-bar-target=""
      data-testid="todo-sync-placeholder"
      className={cn(
        SYNC_SLOT_CLASS,
        "pointer-events-none invisible hidden [:root[data-boot-account=in]_&]:flex",
      )}
    >
      <SyncSlotFace
        icon={<Icon size={15} strokeWidth={1.75} />}
        word={SYNC_NAME}
      />
    </span>
  );
}

/**
 * The sync's settings on a phone: a sheet over the page, opened from the
 * bar's sync slot or the first visit. It's the page's, outside the drawer, so
 * it covers the tab bar as every sheet does.
 */
export function SyncSheet({
  hasFileItems,
  now,
}: {
  hasFileItems: boolean;
  now: number;
}) {
  const open = useTodoWorkbench((s) => s.elmsOpen);
  return (
    <Sheet open={open} onOpenChange={openElmsSettings}>
      {/* Its title heads what's in it (DESIGN §7.8): never lighter. */}
      <SheetTitle className="emph-title px-4 pb-2 text-sm">
        {SYNC_NAME}
      </SheetTitle>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pb-6">
        <SyncSettings
          hasFileItems={hasFileItems}
          now={now}
          onDone={() => openElmsSettings(false)}
        />
      </div>
    </Sheet>
  );
}
