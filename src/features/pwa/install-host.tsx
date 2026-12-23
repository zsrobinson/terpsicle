import { type ComponentProps, useEffect } from "react";
import { lazySurface } from "~/components/lazy-surface";
import type { InstallDialog as Dialog } from "./install-dialog";
import { captureInstallPrompt, useInstall } from "./install-store";

// Mounted once for every page (src/features/pwa/pwa.tsx): keeps the browser's install
// prompt, and shows the dialog when `requestInstallPrompt` or the "Install
// app" item opens it. The dialog's code loads only then.

const InstallDialog = lazySurface<
  ComponentProps<typeof Dialog> & {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    quiet: boolean;
  }
>(() => import("./install-dialog").then((m) => m.InstallDialog), "Install app");

/** Its code didn't come: closed, which isn't a dismissal. */
const drop = () => useInstall.setState({ open: null });

export function InstallHost() {
  const open = useInstall((s) => s.open);
  useEffect(() => captureInstallPrompt(), []);
  if (open === null) return null;
  return (
    <InstallDialog
      open
      onOpenChange={drop}
      quiet={open.from !== "menu"}
      method={open.method}
    />
  );
}
