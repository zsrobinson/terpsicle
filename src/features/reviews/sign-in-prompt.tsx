import type { ReactNode } from "react";
import { GoogleSignIn } from "~/features/auth/sign-in-panel";

/** This page's address, asking for the form when `write` says who it's for. */
function hereAgain(write: string | null): string {
  if (typeof window === "undefined") return "/reviews";
  const { pathname, search } = window.location;
  if (write === null) return `${pathname}${search}`;
  const params = new URLSearchParams(search);
  params.set("write", write);
  return `${pathname}?${params}`;
}

/** Why to sign in, then the Google (or test mode) button, back to this page. */
export function SignInHere({
  write = null,
  children,
}: {
  /** You came to write: `?write`'s value, which opens the form on the way back. */
  write?: string | null;
  children: ReactNode;
}) {
  const here = hereAgain(write);
  return (
    <div className="flex flex-col items-start gap-4">
      <p className="text-fg text-sm">{children}</p>
      <GoogleSignIn returnTo={here} from="reviews" />
    </div>
  );
}
