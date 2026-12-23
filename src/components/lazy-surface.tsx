import { type ReactNode, useEffect } from "react";
import { type LazyComponent, lazyComponent } from "~/lib/lazy-component";

// What a press opens (a sheet, a popover, a dialog), its code loaded on first
// use. A surface whose code doesn't arrive has nowhere of its own to say so: a
// note does, the surface goes back to closed with focus where it was, and the
// next press asks for the code again before it says so again.

interface SurfaceProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** It opened by itself, not from a press: without its code, no note. */
  quiet?: boolean;
}

export function lazySurface<P extends SurfaceProps>(
  load: () => Promise<(props: P) => ReactNode>,
  /** What didn't load, as the note starts: "Notifications". */
  name: string,
): LazyComponent<P> {
  const Surface = lazyComponent<P>(load, Missing, { Loading: null });

  function Missing({ open, onOpenChange, quiet = false }: P) {
    useEffect(() => {
      if (!open) return;
      let current = true;
      void Surface.preload().then((here) => {
        if (here || !current) return;
        onOpenChange(false);
        if (quiet) return;
        // The toasts' own chunk, which the root has loaded by now
        // (src/routes/__root.tsx): the bar doesn't carry sonner for this.
        void import("~/ui/sonner").then(
          (m) =>
            m?.noteToast(
              `${name} didn't load. Check your connection and try again.`,
              { id: "surface-missing" },
            ),
          () => {},
        );
      });
      return () => {
        current = false;
      };
    }, [open, onOpenChange, quiet]);
    return null;
  }

  return Surface;
}
