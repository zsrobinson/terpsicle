import { cn } from "cn";
import {
  type ComponentProps,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type SaveShape,
  type SaveState,
  type SyncStatusWord,
  saveAnnouncement,
  saveState,
} from "~/core/sync/save-state";
import { useAccount } from "~/features/auth/account-store";
import { useOnline } from "~/hooks/use-online";
import { lazyComponent } from "~/lib/lazy-component";
import { ActionMenuText } from "~/ui/action-menu";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import type { SaveAction as Action } from "./save-action";
import { useSyncStatus } from "./status";

// The save dot (docs/PRODUCT-MODEL.md §6.1; CONTEXT.md): where a workbench's
// changes are, in one 8px dot in a fixed 24px slot of the bar, the same in
// Schedule, Four-year and Todo. Its three shapes and their sentences come
// from ~/core/sync/save-state. Hover or focus says the sentence; a click
// opens it with what to do; a polite live region says the changes that
// matter. Nothing else in the frame announces offline.

/** A minute's tick, so "Saved to your account · 2 minutes ago" stays true. */
function useMinute(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [on]);
  return now;
}

/**
 * Where the account stands for the dot: unknown while /api/me answers,
 * unless this browser was last signed in, when it's checking with the
 * account (the dot pulses rather than claiming "Saved in this browser").
 */
function useAccountForSave(): "signed-in" | "signed-out" | "unknown" {
  return useAccount((s) =>
    s.status === "loading"
      ? s.lastKnown === "signed-in"
        ? "signed-in"
        : "unknown"
      : s.status === "signed-in"
        ? "signed-in"
        : "signed-out",
  );
}

/**
 * Plan sync's dot, for Schedule and Four-year: the engine's status, the
 * browser's network, and, for Four-year, a browser that won't store it.
 * `reachable` false is a page cut off from Terpsicle though the browser
 * says it's online (the scheduler's catalog).
 */
export function usePlanSaveState(
  storageFailed = false,
  reachable = true,
): {
  state: SaveState;
  sync: SyncStatusWord;
  retry: (() => void) | null;
} {
  const account = useAccountForSave();
  const sync = useSyncStatus((s) => s.status);
  const savedAt = useSyncStatus((s) => s.savedAt);
  const retry = useSyncStatus((s) => s.syncNow);
  const online = useOnline() && reachable;
  const now = useMinute(savedAt !== null);
  return {
    state: saveState({ account, sync, online, storageFailed, savedAt, now }),
    sync,
    retry,
  };
}

/** The dot itself: a shape as well as a color (§6.1). */
function Dot({ shape }: { shape: SaveShape }) {
  return (
    <span
      aria-hidden="true"
      className="relative flex size-2 items-center justify-center"
    >
      {shape === "saving" ? (
        // The ring pulses (opacity only); Reduce Motion stops every
        // animation (styles.css), so there it holds still.
        <span
          className={cn(
            "absolute -inset-1 animate-pulse ring-2 ring-ok",
            RADIUS.dot,
          )}
        />
      ) : null}
      <span
        className={cn(
          "size-2",
          RADIUS.dot,
          shape === "unsaved" ? "border-2 border-warn" : "bg-ok",
        )}
      />
    </span>
  );
}

/** What a save on its way ends as: the saving box's width is this one's. */
const JUST_SAVED = saveState({
  account: "signed-in",
  sync: "saved",
  online: true,
  savedAt: 0,
  now: 0,
}).detail;

// What the popover offers under its sentence, once the page is up: signed out
// it brings the Google button. Without its code, the sentence alone.
const SaveAction = lazyComponent<ComponentProps<typeof Action>>(
  () => import("./save-action").then((m) => m.SaveAction),
  () => null,
  { Loading: null },
);

/**
 * The popover's words and what to do about them. Open, its box holds still
 * while the state under it changes: it never gets smaller than it's been (a
 * retry's button going as the save starts), a save on its way has the room its
 * answer needs, and "2 minutes ago" is as of opening, until there's a new
 * sentence to say. All of it here, so it holds before the action's code is in.
 */
function SaveBox({
  state,
  onRetry,
  onSignIn,
}: {
  state: SaveState;
  onRetry?: (() => void) | null;
  onSignIn: () => void;
}) {
  const [shown, setShown] = useState(state);
  if (shown.reason !== state.reason || shown.action !== state.action)
    setShown(state);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // Laid-out sizes: the popup is still growing into place.
    const hold = () => {
      el.style.minWidth = `${el.offsetWidth}px`;
      el.style.minHeight = `${el.offsetHeight}px`;
    };
    hold();
    const grown = new ResizeObserver(hold);
    grown.observe(el);
    return () => grown.disconnect();
  }, []);
  return (
    <div ref={box}>
      <p>{shown.detail}</p>
      {shown.reason === "saving" ? (
        <p aria-hidden="true" className="invisible h-0 overflow-hidden">
          {JUST_SAVED}
        </p>
      ) : null}
      {shown.action ? (
        <SaveAction
          action={shown.action}
          onRetry={onRetry}
          onSignIn={onSignIn}
        />
      ) : null}
    </div>
  );
}

/**
 * The bar's save dot. `quietWhenSaved` is a phone's: there it sits beside the
 * account, signed in (`:root[data-boot-account=in]`, ~/lib/boot-hints, so from
 * the first paint), and offline or a failed save turns it hollow in place, so
 * the bar's end never moves. Signed out your changes are always saved in this
 * browser, so it takes no room then, unless something isn't saved (a browser
 * that won't store them).
 */
export function SaveDot({
  state,
  sync,
  onRetry,
  quietWhenSaved = false,
}: {
  state: SaveState;
  /** The engine's own status, for tests and the gate (`data-sync-status`). */
  sync?: SyncStatusWord;
  onRetry?: (() => void) | null;
  quietWhenSaved?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const spoken = useAnnouncement(state);
  useEffect(() => {
    void SaveAction.preload();
  }, []);
  // Unseen where a phone's dot has nothing to change to: signed out.
  const quiet = quietWhenSaved && state.shape !== "unsaved";
  return (
    <>
      {/* Out of the bar's flow, and heard whether the dot shows or not. */}
      <span role="status" data-save-status="" className="sr-only">
        {spoken}
      </span>
      <span
        data-save-dot=""
        // The bar's 28px from the first paint, where it shows.
        className={cn(
          "flex size-7 shrink-0 items-center justify-center",
          quiet && "hidden [:root[data-boot-account=in]_&]:flex",
        )}
      >
        <Popover open={open} onOpenChange={setOpen}>
          <WithTooltip label={state.line} side="bottom">
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={state.line}
                  data-save-shape={state.shape}
                  data-sync-status={sync}
                  className={cn(
                    "flex size-7 items-center justify-center focus-ring outline-hidden transition-colors hover:bg-hover data-popup-open:bg-hover finger:hit",
                    RADIUS.control,
                  )}
                />
              }
            >
              <Dot shape={state.shape} />
            </PopoverTrigger>
          </WithTooltip>
          <PopoverContent
            side="bottom"
            align="end"
            aria-label="Where your changes are"
            // As wide as its sentence, up to the kit's 288px.
            className="w-fit max-w-72"
          >
            <SaveBox
              state={state}
              onRetry={onRetry}
              onSignIn={() => setOpen(false)}
            />
          </PopoverContent>
        </Popover>
      </span>
    </>
  );
}

/** The live region's words: only what changed and matters (§6.1). */
function useAnnouncement(state: SaveState): string {
  const settled = useRef<SaveState | null>(null);
  const [spoken, setSpoken] = useState("");
  useEffect(() => {
    const words = saveAnnouncement(settled.current, state);
    if (words) setSpoken(words);
    if (state.reason !== "saving") settled.current = state;
  }, [state]);
  return spoken;
}

/**
 * The account menu's status line, the dot's long form (§2.5): where a phone
 * reads where its changes are, at every moment.
 */
export function SaveLine() {
  const { state, sync } = usePlanSaveState();
  return (
    <ActionMenuText className="flex items-center gap-2 text-sm">
      <span
        data-save-shape={state.shape}
        data-sync-status={sync}
        className="flex size-4 shrink-0 items-center justify-center"
      >
        <Dot shape={state.shape} />
      </span>
      <span>{state.line}</span>
    </ActionMenuText>
  );
}
