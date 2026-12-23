import { LogOut, MonitorX, Settings, ShieldCheck } from "lucide-react";
import { type ReactNode, useState } from "react";
import { AboutItems } from "~/components/product-menu-rows";
import { ThemeMenuItems } from "~/components/theme-toggle";
import type { MeUser } from "~/core/schema";
import { InstallAppMenuItem } from "~/features/pwa/install-entry";
import { SaveLine } from "~/features/sync/save-dot";
import { track } from "~/lib/analytics";
import {
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { noteToast } from "~/ui/toast";
import {
  PLANS_KEPT_NOTE,
  PlansKeptError,
  REMOVE_NOTE,
  SIGN_OUT_NOTE,
  signOutFailure,
  useAccount,
} from "./account-store";

// What the account menu holds (docs/PRODUCT-MODEL.md §2.5), signed in and
// out. Its own chunk: every page has the button, and nothing in here is on
// screen until it's pressed (./account-button asks for it once the page is
// up).

/**
 * The rows every account menu shares (§2.5's 3 to 7): Settings, the theme,
 * Install, a phone's own rows, then About.
 */
export function MenuRows({
  phoneItems,
  admin = false,
}: {
  phoneItems: ReactNode;
  admin?: boolean;
}) {
  return (
    <>
      <ActionMenuLinkItem
        href="/settings"
        icon={<Settings aria-hidden="true" className="text-muted" />}
      >
        Settings
      </ActionMenuLinkItem>
      {admin ? (
        <ActionMenuLinkItem
          href="/admin"
          icon={<ShieldCheck aria-hidden="true" className="text-muted" />}
        >
          Admin
        </ActionMenuLinkItem>
      ) : null}
      <ThemeMenuItems />
      <InstallAppMenuItem />
      {phoneItems ? (
        <>
          <ActionMenuSeparator />
          {phoneItems}
        </>
      ) : null}
      <ActionMenuSeparator />
      <AboutItems icons />
    </>
  );
}

/** Who's signed in and where their changes are, the shared rows, then Sign out. */
export function AccountItems({
  user,
  phoneItems,
  onSignedOut,
}: {
  user: MeUser;
  phoneItems: ReactNode;
  /** Closes the menu: it stays open through a sign-out to say if it failed. */
  onSignedOut: () => void;
}) {
  const signOut = useAccount((s) => s.signOut);
  const [working, setWorking] = useState<"sign-out" | "remove" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const run = (removeLocal: boolean) => {
    setWorking(removeLocal ? "remove" : "sign-out");
    setFailed(null);
    signOut({ removeLocal })
      .then(() => {
        track("signed_out", { removedLocal: removeLocal });
        onSignedOut();
      })
      .catch((error: unknown) => {
        if (error instanceof PlansKeptError) {
          track("signed_out", { removedLocal: false });
          noteToast("Signed out", { description: PLANS_KEPT_NOTE });
        } else setFailed(signOutFailure(error));
      })
      .finally(() => setWorking(null));
  };
  return (
    <>
      <ActionMenuText className="py-2">
        <span
          data-private=""
          className="block truncate font-medium text-sm text-fg"
        >
          {user.name}
        </span>
        <span data-private="" className="block truncate text-muted text-xs">
          {user.email}
        </span>
      </ActionMenuText>
      <SaveLine />
      <ActionMenuSeparator />
      <MenuRows phoneItems={phoneItems} admin={user.isAdmin} />
      <ActionMenuSeparator />
      <ActionMenuItem
        keepOpen
        note={SIGN_OUT_NOTE}
        icon={<LogOut aria-hidden="true" className="text-muted" />}
        disabled={working !== null}
        onSelect={() => run(false)}
      >
        {working === "sign-out" ? "Signing out…" : "Sign out"}
      </ActionMenuItem>
      <ActionMenuItem
        keepOpen
        note={`For a shared computer. ${REMOVE_NOTE}`}
        // Taken off this device, not deleted: they stay on the account.
        icon={<MonitorX aria-hidden="true" className="text-muted" />}
        disabled={working !== null}
        onSelect={() => run(true)}
      >
        {working === "remove"
          ? "Saving and removing…"
          : "Sign out and remove plans from this device"}
      </ActionMenuItem>
      {failed ? (
        <ActionMenuText>
          <p role="status">{failed}</p>
        </ActionMenuText>
      ) : null}
    </>
  );
}
