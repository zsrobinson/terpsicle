import type { QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { SavedWork } from "~/core/routing";
import { watchToastUp } from "~/features/alerts/seat-watches";
import { useAccount } from "~/features/auth/account-store";
import { markReturning } from "~/features/marketing/returning";
import {
  claimAccountSync,
  settleAccountPrefs,
  showSyncedPrefs,
} from "~/features/prefs/synced-prefs";
import type { SyncHost } from "~/features/sync/running";
import { useSyncStatus } from "~/features/sync/status";
import { track } from "~/lib/analytics";
import { rememberFrame } from "~/lib/boot-hints";
import type { ClientConfig } from "~/lib/config";
import {
  applyThemePreference,
  readThemePreference,
  subscribeThemePreference,
} from "~/lib/theme";
import { termsSettled, useCatalog } from "~/state/catalog-store";
import { createDataSource } from "~/state/data-source";
import { TerpsicleDb } from "~/state/db";
import { demoRequested, loadDemoState } from "~/state/demo";
import { newLocalId, nowIso } from "~/state/ids";
import {
  followSaved,
  hydrate,
  hydrateEmpty,
  type Persistence,
  startPersisting,
} from "~/state/persist";
import { connectPublished } from "~/state/query/published";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { noteToast } from "~/ui/toast";
import { trackCatalogEvent } from "./actions";

/**
 * What earlier visits to the scheduler in this tab were still saving as they
 * were left. Leaving doesn't wait for it; the next visit does, or it would
 * show, and then save, what was there before the last change.
 */
let leaving: Promise<unknown> = Promise.resolve();

/**
 * Loads this browser's plans and prefs and connects the catalog: what the
 * scheduler stands on.
 */
export function useBootstrap(config: ClientConfig, client: QueryClient) {
  useEffect(() => {
    let cancelled = false;
    useUi.setState({ restored: false });
    // This page's plan sync carries the synced prefs: none of its own for them.
    const releaseSync = claimAccountSync();
    let persistence: Persistence | undefined;
    let stopReturning: (() => void) | undefined;
    let stopAccount: (() => void) | undefined;
    let stopTheme: (() => void) | undefined;
    let stopSidebar: (() => void) | undefined;
    let stopFollowing: (() => void) | undefined;
    let sync: typeof import("~/features/sync/boot") | undefined;
    const db = new TerpsicleDb();
    // The email-token seat alerts' old local list: seat watches live on the
    // account now (V2.md §6.5).
    db.table("settings")
      .delete("seatAlerts")
      .catch(() => {});

    void (async () => {
      // Nothing may take the workspace for loaded until what follows its
      // changes is here: React runs effects the moment it's marked, and a first
      // visit's Plan A, made then, would never be saved. With the demo, not
      // until that's in either: it replaces what's saved.
      const demo = demoRequested(window.location.search);
      try {
        await leaving;
        await hydrate(db, { hold: true, cancelled: () => cancelled });
        if (cancelled) return;
        persistence = startPersisting(db, (error) => {
          console.error(error);
          noteToast(
            "Couldn't save your last change. Your browser's storage may be full.",
            { id: "storage-write" },
          );
        });
        // `/` skips the marketing page once something here is someone's own.
        const mark = ({ plans, blocks }: Pick<SavedWork, "plans" | "blocks">) =>
          markReturning({ plans, blocks, fourYear: [] });
        mark(useWorkspace.getState());
        stopReturning = useWorkspace.subscribe((next, prev) => {
          if (next.plans !== prev.plans || next.blocks !== prev.blocks)
            mark(next);
        });
        if (!demo) useWorkspace.setState({ hydrated: true });
        // Plan sync loads only with a session, so signed-out visitors download
        // none of it (scripts/check-bundle.ts). It starts once the term list
        // has settled: a first visit's Plan A waits for a term, and a device's
        // first sign-in joins only what exists by then.
        const host: SyncHost = {
          db,
          persistence,
          workspace: useWorkspace,
          status: useSyncStatus,
          ids: { now: nowIso, newId: newLocalId },
          reloadAccount: () => void useAccount.getState().load(),
          toast: (title, description) =>
            noteToast(title, description ? { description } : {}),
          answering: watchToastUp,
          trackFirstSignIn: (counts) => track("sync_first_sign_in", counts),
          showPrefs: showSyncedPrefs,
          settled: settleAccountPrefs,
        };
        const follow = () => {
          const { status, user } = useAccount.getState();
          if (status === "signed-in" && user)
            void Promise.all([
              import("~/features/sync/boot"),
              termsSettled(),
            ]).then(([module]) => {
              // Signed out (or someone else) while it loaded.
              if (cancelled || useAccount.getState().user?.id !== user.id)
                return;
              sync = module;
              module.startSync(host, user.id);
            });
          else if (status === "signed-out") sync?.stopSync(host);
        };
        follow();
        stopAccount = useAccount.subscribe((next, prev) => {
          if (next.status !== prev.status || next.user?.id !== prev.user?.id)
            follow();
        });
        if (demo) await loadDemoState(() => cancelled);
        if (cancelled) return;
        stopFollowing = followSaved(db, persistence, async () => {
          const { applyRemoteChange } = await import(
            "~/features/sync/remote-change"
          );
          return (change) => applyRemoteChange(useWorkspace, change);
        });
      } catch (error) {
        // Closed by our own cleanup (a remount): not a storage problem.
        if (cancelled) return;
        console.error(error);
        hydrateEmpty();
        noteToast(
          "This browser won't let Terpsicle store schedules, so changes last only until you close the tab.",
          { id: "storage-open" },
        );
      }
      // The theme may have changed on another page since UiPrefs were
      // saved; the store follows the saved copy from here on (~/lib/theme.ts).
      const followTheme = () => {
        const theme = readThemePreference();
        if (useUi.getState().theme !== theme) useUi.getState().setTheme(theme);
      };
      followTheme();
      stopTheme = subscribeThemePreference(followTheme);
      applyThemePreference(readThemePreference());
      // The URL's term and plan are followed from here on, and a plain
      // /schedule opens the saved view: before, loading saved prefs or the
      // demo would undo them (schedule-nav.ts).
      if (!cancelled) {
        useUi.setState({ restored: true });
        // The frame snapshot's sidebar, for the next first paint
        // (~/lib/boot-hints): kept as it changes from here on.
        const remember = (open: boolean) =>
          rememberFrame({ sidebar: open ? undefined : "closed" });
        remember(useUi.getState().sidebarOpen);
        stopSidebar = useUi.subscribe((next, prev) => {
          if (next.sidebarOpen !== prev.sidebarOpen) remember(next.sidebarOpen);
        });
      }
    })();

    void (async () => {
      const catalog = useCatalog.getState();
      // Back from another product: the catalog is still here, and connecting
      // again would throw it away and build it again, department by
      // department, under the week. What's behind, its poll brings.
      if (catalog.client !== client) {
        const source = await createDataSource(config);
        if (cancelled) return;
        // Every published file is a query in the page's client, saved on this
        // device (DATA.md §5.5); mock and live keep apart by their keys.
        catalog.connect(client, source, { onEvent: trackCatalogEvent });
        connectPublished(source);
      }
      // A failure shows in place of the calendar, with a retry (catalog-error.tsx).
      await catalog.loadTerms();
    })();

    return () => {
      cancelled = true;
      releaseSync();
      stopAccount?.();
      stopTheme?.();
      stopSidebar?.();
      stopFollowing?.();
      sync?.leaveSync();
      persistence?.stop();
      stopReturning?.();
      // Closed under them, the last changes would be refused and lost.
      leaving = leaving
        .then(() => persistence?.flushed())
        .finally(() => db.close());
      // The stores outlive the page (Plan → Schedule again in the same tab):
      // until the next mount has read IndexedDB, nothing may treat them as
      // loaded, or a change made first would be overwritten by that read.
      useWorkspace.setState({ hydrated: false });
      useUi.setState({ restored: false });
    };
  }, [config, client]);
}
