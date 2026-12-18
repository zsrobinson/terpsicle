import { CircleAlert } from "lucide-react";
import { useEffect } from "react";
import {
  safeReturnPath,
  signInErrorMessage,
  UMD_ACCOUNTS_WORDS,
} from "~/core/auth";
import type { SignInError } from "~/core/schema";
import { track } from "~/lib/analytics";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { AccountPage } from "./account-page";
import { useAccount } from "./account-store";
import { SignInPanel } from "./sign-in-panel";

/**
 * `/signin?error=<code>&return=<path>` (V2.md §1.1): where a sign-in that
 * didn't finish lands, with plain words and another try. Test mode's start
 * lands here too, without an error, to pick a test person.
 */
export function SignInPage({
  error,
  returnTo,
}: {
  error: SignInError | undefined;
  returnTo: string | undefined;
}) {
  const status = useAccount((s) => s.status);
  const signInOn = useAccount((s) => s.flags.signIn);
  const back = safeReturnPath(returnTo, "/");

  useEffect(() => {
    if (error) track("signin_failed", { reason: error });
  }, [error]);

  return (
    <AccountPage
      title="Sign in"
      busy={status === "loading"}
      foot={
        <>
          <p>
            Google says your organization blocked Terpsicle? UMD's Google
            settings stopped that account. Try your other UMD account if you
            have one ({UMD_ACCOUNTS_WORDS}), or ask UMD's IT Service Desk to
            allow Terpsicle. Schedule and Plan work without signing in.
          </p>
          <WithTooltip label="Everything works without signing in">
            <a
              href={back}
              className="w-fit font-medium text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
            >
              Back to Terpsicle
            </a>
          </WithTooltip>
        </>
      }
    >
      {error ? (
        <p className="flex items-start gap-2 text-error">
          <CircleAlert
            size={16}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          {signInErrorMessage(error)}
        </p>
      ) : null}
      {status === "loading" ? (
        // The panel most visitors get holds its place unseen, so the words
        // below it don't drop when the answer comes.
        <div className="grid">
          <div
            aria-hidden="true"
            inert
            className="invisible col-start-1 row-start-1"
          >
            <SignInPanel returnTo={back} from="signin-page" pitch={!error} />
          </div>
          <div className="col-start-1 row-start-1">
            <RowSkeleton
              rows={1}
              inset={false}
              label="Checking whether you're signed in"
            />
          </div>
        </div>
      ) : status === "signed-in" ? (
        <p className="text-muted">You're signed in.</p>
      ) : signInOn ? (
        <SignInPanel returnTo={back} from="signin-page" pitch={!error} />
      ) : error === "unavailable" ? null : (
        <p className="text-muted">{signInErrorMessage("unavailable")}</p>
      )}
    </AccountPage>
  );
}
