import type { ReactNode } from "react";
import { GoogleSignIn } from "~/features/auth/sign-in-panel";

/** Why to sign in, then the Google (or test mode) button, back to this page. */
export function SignInHere({ children }: { children: ReactNode }) {
  const here =
    typeof window === "undefined"
      ? "/reviews"
      : `${window.location.pathname}${window.location.search}`;
  return (
    <div className="flex flex-col items-start gap-4">
      <p className="text-fg text-sm">{children}</p>
      <GoogleSignIn returnTo={here} from="reviews" />
    </div>
  );
}
