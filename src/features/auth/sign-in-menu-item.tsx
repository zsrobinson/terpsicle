import { LogIn } from "lucide-react";
import { signInStartHref } from "~/core/auth";
import { SIGN_IN_START_PATH } from "~/core/schema";
import { track } from "~/lib/analytics";
import { ActionMenuLinkItem } from "~/ui/action-menu";
import { useAccount } from "./account-store";
import { type SignInFrom, signInHint } from "./sign-in-panel";

/**
 * {@link GoogleSignIn} as a menu's row, where a button of its own has no
 * place (a phone's action sheet): the same start, in words.
 */
export function SignInMenuItem({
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
    <ActionMenuLinkItem
      icon={<LogIn aria-hidden="true" className="text-muted" />}
      tooltip={signInHint(testMode)}
      render={
        <a
          href={signInStartHref(SIGN_IN_START_PATH, returnTo)}
          onClick={() => {
            onStart?.();
            track("signin_started", { from });
          }}
        />
      }
    >
      {testMode ? "Sign in (test mode)" : "Sign in with Google"}
    </ActionMenuLinkItem>
  );
}
