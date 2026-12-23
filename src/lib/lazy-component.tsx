import { type ReactNode, useEffect, useSyncExternalStore } from "react";

// A component whose code loads on first use, for what a page draws only
// sometimes: the router's loading and failure states, the toasts, the marketing
// page's account menu. Like `React.lazy`, it suspends until the code is here.
// Unlike it, a chunk that doesn't arrive never throws and never sticks:
// `Fallback` shows instead, and the code is asked for again when it mounts next
// and when the browser comes back online.
//
// `Loading` shows while the code comes, instead of suspending (nothing, if it's
// null), for code that loads after the page is up: React could leave a render
// that suspended on a chunk that then failed uncommitted, and with it every
// other update in that render. Suspending is for what the server rendered and
// hydration must match (the route states).

type Component<P> = (props: P) => ReactNode;

export type LazyComponent<P> = Component<P> & {
  /** Fetches the code; settles once it's here or has failed. */
  preload: () => Promise<void>;
  /** Whether the code is here. */
  arrived: () => boolean;
};

const LOADING = "loading";
const FAILED = "failed";

export function lazyComponent<P extends object>(
  load: () => Promise<Component<P>>,
  Fallback: Component<P>,
  options: {
    /** Shown while the code comes, instead of suspending (above). */
    Loading?: Component<P> | null;
  } = {},
): LazyComponent<P> {
  const suspend = options.Loading === undefined;
  const Loading = options.Loading ?? (() => null);
  let Loaded: Component<P> | null = null;
  let loading: Promise<void> | null = null;
  let failed = false;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const snapshot = () => Loaded ?? (failed ? FAILED : LOADING);

  const missing = () => {
    // The next mount or `online` asks again.
    loading = null;
    failed = true;
    notify();
  };

  const preload = (): Promise<void> => {
    if (Loaded) return Promise.resolve();
    loading ??= load().then((component) => {
      // In a build, a chunk that didn't arrive resolves to nothing instead of
      // rejecting: the head script takes the failure (./load-recovery).
      if (!component) return missing();
      Loaded = component;
      failed = false;
      notify();
    }, missing);
    return loading;
  };

  function Lazy(props: P) {
    const state = useSyncExternalStore(subscribe, snapshot, snapshot);
    const showingFallback = state === FAILED;
    const waiting = state === LOADING;
    useEffect(() => {
      if (waiting) void preload();
      if (!showingFallback) return;
      void preload();
      const retry = () => void preload();
      window.addEventListener("online", retry);
      return () => window.removeEventListener("online", retry);
    }, [showingFallback, waiting]);
    if (state === LOADING) {
      if (suspend) throw preload();
      return <Loading {...props} />;
    }
    if (state === FAILED) return <Fallback {...props} />;
    const Ready = state;
    return <Ready {...props} />;
  }
  return Object.assign(Lazy, { preload, arrived: () => Loaded !== null });
}
