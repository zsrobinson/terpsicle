import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { signInStartHref } from "~/core/auth";
import { SIGN_IN_START_PATH } from "~/core/schema";
import { SettingsSectionPage } from "~/features/settings/section-page";
import { settingsSection } from "~/features/settings/sections";
import { DataRow } from "~/features/your-data/your-data-section";
import { track } from "~/lib/analytics";
import { usePressTwice } from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { RowSkeleton } from "~/ui/skeleton";
import { noteToast, undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { REMOVE_TOOLTIP, signOutFailure, useAccount } from "./account-store";
import { Avatar } from "./avatar";
import { SignInPanel } from "./sign-in-panel";

/** Where people change the name we show (we never edit it). */
export const GOOGLE_PROFILE_URL = "https://myaccount.google.com/personal-info";

const ACCOUNT_PATH = settingsSection("account").path;
const YOUR_DATA_PATH = settingsSection("your-data").path;

/** "Saturday, October 3" in the reader's time zone. */
export function deletionDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/**
 * `/settings/account` (V2.md §1.1), one of Settings' sections: who's signed
 * in, from Google, and signing out; signed out, the way in. A note page in
 * the site's frame, with Back to Settings.
 */
export function AccountSettingsPage() {
  const status = useAccount((s) => s.status);
  return (
    <SettingsSectionPage id="account" busy={status === "loading"}>
      <AccountDetails />
    </SettingsSectionPage>
  );
}

function AccountDetails() {
  const status = useAccount((s) => s.status);
  const signInOn = useAccount((s) => s.flags.signIn);
  const user = useAccount((s) => s.user);
  const deleteAfter = useAccount((s) => s.deleteAfter);

  if (status === "loading")
    return <RowSkeleton rows={2} inset={false} label="Loading your account" />;

  if (status === "signed-in" && user)
    return (
      <div className="flex flex-col gap-3 text-muted">
        <div className="flex items-center gap-3">
          <Avatar name={user.name} size="lg" />
          <div className="min-w-0">
            <p data-private="" className="truncate font-medium text-fg">
              {user.name}
            </p>
            <p data-private="" className="truncate text-xs">
              {user.email}
            </p>
            <p data-private="" className="text-xs">
              Directory ID <span className="ident text-fg">{user.id}</span>
            </p>
          </div>
        </div>
        <p className="text-xs">
          Your name comes from your Google account. Change it there, then sign
          in again to update it. Terpsicle doesn't use your Google photo.{" "}
          <WithTooltip label="Opens Google's account page">
            <a
              href={GOOGLE_PROFILE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
            >
              Google Account
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </WithTooltip>
        </p>
        <AccountActions />
      </div>
    );

  if (deleteAfter)
    return (
      <PendingDeletion deleteAfter={deleteAfter} returnTo={ACCOUNT_PATH} />
    );

  if (!signInOn)
    return <p className="text-muted">Signing in isn't available yet.</p>;

  // The pitch says what signing in adds, so it doesn't also say you aren't.
  return <SignInPanel returnTo={ACCOUNT_PATH} from="settings" />;
}

/**
 * Signed out with the account on its way out: the day it goes, and signing
 * in, which keeps it. On Account, and on Your data right after Delete.
 */
export function PendingDeletion({
  deleteAfter,
  returnTo,
}: {
  deleteAfter: string;
  returnTo: string;
}) {
  return (
    <div className="flex flex-col gap-3 text-muted">
      <p className="text-fg">
        Your account will be deleted on {deletionDay(deleteAfter)}. Sign in
        before then to keep it.
      </p>
      <SignInPanel returnTo={returnTo} from="settings" pitch={false} />
    </div>
  );
}

function AccountActions() {
  const signOut = useAccount((s) => s.signOut);
  const [working, setWorking] = useState<"sign-out" | "remove" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const run = async (kind: "sign-out" | "remove") => {
    setWorking(kind);
    setFailed(null);
    try {
      const removeLocal = kind === "remove";
      await signOut({ removeLocal });
      track("signed_out", { removedLocal: removeLocal });
      if (removeLocal)
        noteToast("Signed out", {
          description:
            "Your schedules and plans are removed from this browser. They're still on your account.",
        });
    } catch (error) {
      setFailed(signOutFailure(error));
    } finally {
      setWorking(null);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <WithTooltip label="Your schedules and plans stay on this device">
        <Button
          variant="outline"
          size="sm"
          disabled={working !== null}
          onClick={() => void run("sign-out")}
        >
          {working === "sign-out" ? "Signing out…" : "Sign out"}
        </Button>
      </WithTooltip>
      {/* Sign out is the action. Clearing this device too is the rarer
          one, for a shared computer: a line under it, its words a link,
          flush with the column at every width. */}
      <p className="text-muted text-xs">
        On a shared computer?{" "}
        <WithTooltip label={REMOVE_TOOLTIP}>
          <button
            type="button"
            disabled={working !== null}
            onClick={() => void run("remove")}
            className="hit text-fg underline decoration-hairline-strong underline-offset-2 transition-colors hover:decoration-fg disabled:opacity-50"
          >
            {working === "remove"
              ? "Saving and removing…"
              : "Sign out and remove plans from this device"}
          </button>
        </WithTooltip>
      </p>
      {failed ? <InlineError message={failed} className="py-0" /> : null}
    </div>
  );
}

/**
 * "Delete your account", in Your data: no confirmation dialog (DESIGN §5).
 * It takes two presses on the same spot, like every big delete (docs/
 * decisions.md, "Press twice for big deletes"). The account waits a week,
 * and Undo signs back in, which keeps it.
 */
export function DeleteAccount() {
  const deleteAccount = useAccount((s) => s.deleteAccount);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const { armed, press } = usePressTwice("Delete your account?");

  const run = async () => {
    setWorking(true);
    setFailed(false);
    try {
      const due = await deleteAccount();
      track("account_deletion_requested", {});
      undoToast({
        id: "account-delete",
        message: `Deleting your account on ${deletionDay(due)}`,
        description: "Undo signs you back in and keeps it.",
        tooltip: "Sign back in and keep your account",
        onUndo: () => {
          track("signin_started", { from: "undo" });
          window.location.assign(
            signInStartHref(SIGN_IN_START_PATH, YOUR_DATA_PATH),
          );
        },
      });
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
    }
  };

  return (
    <DataRow
      title="Delete your account"
      description="Signs you out everywhere, then waits a week: signing in before then keeps it. After that, your profile, synced plans, four-year plans, settings, Todo tasks, seat watches and chat messages are gone for good, and what was encrypted can't be read again, even from a backup. Reviews you posted stay up with no name on them. Plans in this browser stay."
      action={
        <WithTooltip
          label={
            armed
              ? "Press again to delete"
              : "Signs you out everywhere. The account goes after a week unless you sign in again."
          }
        >
          <Button
            variant="outline"
            size="sm"
            disabled={working}
            data-armed={armed || undefined}
            className={
              armed
                ? "border-transparent bg-error-soft text-error hover:bg-error-soft"
                : undefined
            }
            onClick={() => {
              if (press()) void run();
            }}
          >
            {working ? (
              "Deleting…"
            ) : armed ? (
              // Said aloud as it changes, like a press-twice menu item.
              <span aria-live="assertive">Delete your account?</span>
            ) : (
              "Delete account"
            )}
          </Button>
        </WithTooltip>
      }
    >
      {failed ? (
        <InlineError
          message="That didn't go through. Check your connection and try again."
          className="pb-0 text-xs"
        />
      ) : null}
    </DataRow>
  );
}
