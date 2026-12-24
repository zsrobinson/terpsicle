import { cn } from "cn";
import { useEffect } from "react";
import {
  safeReturnPath,
  signInErrorMessage,
  UMD_ACCOUNTS_WORDS,
} from "~/core/auth";
import type { SignInError } from "~/core/schema";
import { track } from "~/lib/analytics";
import { InlineError } from "~/ui/inline-error";
import { RowSkeleton } from "~/ui/skeleton";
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
  const loading = status === "loading";
  const back = safeReturnPath(returnTo, "/");

  useEffect(() => {
    if (error) track("signin_failed", { reason: error });
  }, [error]);

  return (
    <AccountPage
      title="Sign in"
      busy={loading}
      foot={
        <>
          <p>
            Google says your organization blocked Terpsicle? UMD's Google
            settings stopped that account. Try your other UMD account if you
            have one ({UMD_ACCOUNTS_WORDS}), or ask UMD's IT Service Desk to
            allow Terpsicle. Schedule and Plan work without signing in.
          </p>
          <a
            href={back}
            className="hit w-fit font-medium text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
          >
            Back to Terpsicle
          </a>
        </>
      }
    >
      {error ? (
        // The kit's error: its words in ink, no icon or red; the panel
        // under it is the other try.
        <InlineError message={signInErrorMessage(error)} className="py-0" />
      ) : null}
      {status === "signed-in" ? (
        <p className="text-muted">You're signed in.</p>
      ) : loading || signInOn ? (
        // One panel from the server's HTML on: a button swapped for its twin
        // while it's pressed loses the click. A browser last signed out
        // (~/lib/boot-hints) can start at once, before the page's code. For
        // anyone else the panel holds its place unseen until the account
        // answers, so the words below it don't drop.
        <div className="grid">
          <div
            className={cn(
              "col-start-1 row-start-1 flex flex-col gap-4",
              loading && "invisible [:root[data-boot-account=out]_&]:visible",
            )}
          >
            <SignInPanel returnTo={back} from="signin-page" pitch={!error} />
          </div>
          {loading ? (
            <div className="col-start-1 row-start-1 [:root[data-boot-account=out]_&]:hidden">
              <RowSkeleton
                rows={1}
                inset={false}
                label="Checking whether you're signed in"
              />
            </div>
          ) : null}
        </div>
      ) : error === "unavailable" ? null : (
        <p className="text-muted">{signInErrorMessage("unavailable")}</p>
      )}
    </AccountPage>
  );
}
