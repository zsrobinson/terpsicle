import { useState } from "react";
import {
  signInPitch,
  signInStartHref,
  TEST_USERS,
  UMD_ACCOUNTS_WORDS,
} from "~/core/auth";
import { SIGN_IN_START_PATH } from "~/core/schema";
import { ProseLink } from "~/features/site/legal";
import { track } from "~/lib/analytics";
import { api } from "~/server/fns/api";
import { Button } from "~/ui/button";
import type { GoogleAction } from "~/ui/empty-state";
import { GoogleButton } from "~/ui/google-button";
import { WithTooltip } from "~/ui/tooltip";
import { useAccount } from "./account-store";

export type SignInFrom =
  | "topbar"
  | "settings"
  | "signin-page"
  | "undo"
  | "reviews"
  | "chat"
  | "todo"
  | "seat-watch";

/** Where a sign-in should come back to: this page. */
export function currentPath(): string {
  const { pathname, search, hash } = window.location;
  return `${pathname}${search}${hash}`;
}

/** What signing in uses, for the button's tooltip. */
export function signInHint(testMode: boolean): string {
  return testMode
    ? "Pick a test person instead of a Google account"
    : `Use your ${UMD_ACCOUNTS_WORDS} account`;
}

/**
 * Sign-in as a first visit's action (`EmptyState`'s primary): the kit's
 * `GoogleButton`, with the same start, words and tooltip as
 * {@link GoogleSignIn}.
 */
export function useSignInAction(
  returnTo: string,
  from: SignInFrom,
): GoogleAction {
  const testMode = useAccount((s) => s.flags.authTestMode);
  return {
    google: {
      href: signInStartHref(SIGN_IN_START_PATH, returnTo),
      onClick: () => track("signin_started", { from }),
      tooltip: signInHint(testMode),
      testMode,
    },
  };
}

/**
 * "Sign in with Google" wherever it's offered: the kit's `GoogleButton`,
 * in Google's own colors, never a product's fill, so sign-in looks the same
 * in every product. It's a link: the start is a navigation. In test mode it
 * says so and leads to /auth/test instead (V2.md §4.6).
 */
export function GoogleSignIn({
  returnTo,
  from,
  onStart,
}: {
  returnTo: string;
  from: SignInFrom;
  /** Runs as the sign-in starts, before the page leaves. */
  onStart?: () => void;
}) {
  const testMode = useAccount((s) => s.flags.authTestMode);
  return (
    <GoogleButton
      href={signInStartHref(SIGN_IN_START_PATH, returnTo)}
      onClick={() => {
        onStart?.();
        track("signin_started", { from });
      }}
      tooltip={signInHint(testMode)}
      testMode={testMode}
    />
  );
}

/**
 * The sign-in sheet's body: why, then the Google button, then what we keep.
 * Nothing to agree to (docs/decisions.md, "Privacy and terms: plain words,
 * nothing to accept"): Privacy is a link for whoever wants the details.
 */
export function SignInPanel({
  returnTo,
  from,
  pitch = true,
}: {
  returnTo: string;
  from: SignInFrom;
  pitch?: boolean;
}) {
  return (
    <div className="space-y-4">
      {pitch ? (
        // What signing in adds where you came from.
        <p className="emph-secondary text-sm">
          {signInPitch(returnTo.split(/[?#]/)[0] ?? "/")}
        </p>
      ) : null}
      <GoogleSignIn returnTo={returnTo} from={from} />
      <p className="text-muted text-sm">
        Use your {UMD_ACCOUNTS_WORDS} account. We keep your name and email,
        never your photo, mail or files.{" "}
        <ProseLink
          to="/privacy"
          tooltip="What Terpsicle keeps about you, and why"
        >
          Privacy
        </ProseLink>{" "}
        has the rest.
      </p>
    </div>
  );
}

/**
 * `/auth/test`'s list, test mode's stand-in for Google (previews, `pnpm
 * dev:mock`, e2e): pick a fixture person. Labeled plainly so nobody takes
 * it for the real thing.
 */
export function TestSignIn({ returnTo }: { returnTo: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const signInAs = async (userId: string) => {
    setBusy(userId);
    setFailed(false);
    try {
      const result = await api.auth.testSignIn({ userId, return: returnTo });
      if (result.status === "signed-in") {
        window.location.assign(result.return);
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    }
    setBusy(null);
  };
  return (
    <div className="space-y-3">
      <p className="text-muted">
        This is a test copy of Terpsicle. Pick a test person; real Google
        accounts can't sign in here.
      </p>
      {/* The kit's buttons, one column at the longest label's width, at
          the heading's left: as wide as the page they were 528px pills
          (review round 13), and centred they stood apart
          from the words above them (review round 14). */}
      <div data-test-users="" className="grid w-max max-w-full gap-1.5">
        {TEST_USERS.map(({ identity, isAdmin }) => (
          <WithTooltip
            key={identity.directoryId}
            label={`Sign in as ${identity.directoryId}${isAdmin ? " (an admin)" : ""}`}
          >
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() => void signInAs(identity.directoryId)}
            >
              {busy === identity.directoryId
                ? "Signing in…"
                : `Sign in as ${identity.name}`}
            </Button>
          </WithTooltip>
        ))}
      </div>
      {failed ? (
        <p role="status" className="text-fg text-sm">
          That didn't work. Try again.
        </p>
      ) : null}
    </div>
  );
}
