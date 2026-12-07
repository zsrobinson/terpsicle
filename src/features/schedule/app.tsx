import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { clientConfig } from "~/lib/config";
import { setFeedbackSources } from "~/lib/feedback-sources";
import { useCurrentPlan } from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { AppShell, type AppShellProps } from "./app-shell";
import { useBootstrap } from "./boot";

/** The app: loads local state and the catalog, then shows the shell. */
export function App(props: AppShellProps) {
  useBootstrap(clientConfig, useQueryClient());
  useFeedbackSources();
  return <AppShell {...props} />;
}

/**
 * Offers the open plan (only the person's own) and the scheduler's
 * settings to feedback's "Include what I was doing".
 */
function useFeedbackSources() {
  const current = useCurrentPlan();
  const ref = useRef(current);
  ref.current = current;
  useEffect(
    () =>
      setFeedbackSources({
        plan: () => {
          const now = ref.current;
          return now && now.source === "own"
            ? { plan: now.plan, blocks: now.blocks }
            : null;
        },
        settings: () => {
          const ui = useUi.getState();
          return {
            sidebarOpen: ui.sidebarOpen,
            sidebarWidth: ui.sidebarWidth,
            themePreference: ui.theme,
            termId: ref.current?.termId ?? null,
            sharedView: ref.current?.source === "shared",
            plans: useWorkspace.getState().plans.length,
          };
        },
      }),
    [],
  );
}
