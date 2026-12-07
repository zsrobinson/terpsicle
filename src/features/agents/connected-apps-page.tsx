import { useAccount } from "~/features/auth/account-store";
import {
  SettingsSectionPage,
  SignInFirst,
} from "~/features/settings/section-page";
import { RowSkeleton } from "~/ui/skeleton";
import { ConnectedAppsSection } from "./connected-apps";

/**
 * `/settings/connected-apps` (docs/MCP.md, "Signed-in server"), one of
 * Settings' sections: the apps that may act for you, with Disconnect.
 * Signed in only.
 */
export function ConnectedAppsPage() {
  const status = useAccount((s) => s.status);
  return (
    <SettingsSectionPage id="connected-apps" busy={status === "loading"}>
      {status === "loading" ? (
        <RowSkeleton
          rows={1}
          inset={false}
          label="Loading your connected apps"
        />
      ) : status === "signed-in" ? (
        <ConnectedAppsSection />
      ) : (
        <SignInFirst
          id="connected-apps"
          why="Apps connect to your account, so sign in to see the ones that can act for you."
        />
      )}
    </SettingsSectionPage>
  );
}
