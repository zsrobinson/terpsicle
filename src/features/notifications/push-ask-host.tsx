import { type ComponentProps, useEffect } from "react";
import { lazySurface } from "~/components/lazy-surface";
import { useAccount } from "~/features/auth/account-store";
import { askForPush, usePushAsk } from "./push-ask";
import type { PushAskSheet as Sheet } from "./push-ask-sheet";

// Mounted once for every page, beside the install prompt's host
// (src/features/pwa/pwa-client.tsx): shows the iPhone sheet when a moment asks with
// it, and on the Home Screen app's first launch (once signed in there: the
// Home Screen app keeps its own sign-in) asks with the Turn on step. The
// sheet's code loads only then.

const PushAskSheet = lazySurface<
  ComponentProps<typeof Sheet> & {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    quiet: boolean;
  }
>(() => import("./push-ask-sheet").then((m) => m.PushAskSheet), "This");

/** Its code didn't come: it goes unasked, which isn't "Not now". */
const drop = () => usePushAsk.setState({ sheet: null });

export function PushAskHost() {
  const sheet = usePushAsk((s) => s.sheet);
  const signedIn = useAccount((s) => s.status === "signed-in");
  useEffect(() => {
    if (signedIn) void askForPush("home-screen");
  }, [signedIn]);
  if (sheet === null) return null;
  return (
    <PushAskSheet
      open
      onOpenChange={drop}
      quiet
      moment={sheet.moment}
      kind={sheet.kind}
    />
  );
}
