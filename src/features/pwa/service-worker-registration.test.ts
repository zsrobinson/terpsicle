import { describe, expect, it, vi } from "vitest";
import { locationWith } from "~/state/testing";
import {
  registerServiceWorker,
  shouldRegisterServiceWorker,
  UPDATE_CHECK_MS,
  watchForUpdates,
} from "./service-worker-registration";

const fakeNavigator = () => {
  const register = vi.fn(async () => ({}) as ServiceWorkerRegistration);
  return {
    register,
    nav: { serviceWorker: { register } } as unknown as Navigator,
  };
};

const production = { mode: "production", swDev: false };

describe("registerServiceWorker", () => {
  it("registers /sw.js for the whole site on terpsicle.com", () => {
    const { nav, register } = fakeNavigator();
    registerServiceWorker(production, () => {}, nav, "terpsicle.com");
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
  });

  it("stays off PR previews, dev and mock mode", () => {
    const cases: [string, string][] = [
      ["production", "pr-12-terpsicle.zsrobinson.workers.dev"],
      ["production", "localhost"],
      ["development", "localhost"],
      ["mock", "localhost"],
      ["test", "terpsicle.com"],
    ];
    for (const [mode, hostname] of cases) {
      const { nav, register } = fakeNavigator();
      registerServiceWorker({ mode, swDev: false }, () => {}, nav, hostname);
      expect(register, `${mode} on ${hostname}`).not.toHaveBeenCalled();
    }
  });

  it("registers on localhost with VITE_SW_DEV=1, for push work", () => {
    const { nav, register } = fakeNavigator();
    registerServiceWorker(
      { mode: "development", swDev: true },
      () => {},
      nav,
      "localhost",
    );
    expect(register).toHaveBeenCalled();
    expect(
      shouldRegisterServiceWorker(
        { mode: "development", swDev: true },
        "pr-12-terpsicle.zsrobinson.workers.dev",
      ),
    ).toBe(false);
  });

  it("does nothing in browsers without service workers", () => {
    expect(() =>
      registerServiceWorker(
        production,
        () => {},
        {} as Navigator,
        "terpsicle.com",
      ),
    ).not.toThrow();
  });
});

/** A registration and container with just enough to drive `watchForUpdates`. */
function fakeRegistration({
  controlled = true,
  active,
}: {
  controlled?: boolean;
  /** This registration has a version running (it's what controls the page). */
  active?: boolean;
} = {}) {
  const registration = new EventTarget() as EventTarget & {
    active: ServiceWorker | null;
    waiting: ServiceWorker | null;
    installing: ServiceWorker | null;
    update: () => Promise<void>;
  };
  const running = {} as ServiceWorker;
  registration.active = (active ?? controlled) ? running : null;
  registration.waiting = null;
  registration.installing = null;
  registration.update = vi.fn(async () => {});
  const container = new EventTarget() as EventTarget & {
    controller: ServiceWorker | null;
  };
  container.controller = controlled ? running : null;
  const worker = () => {
    const w = new EventTarget() as EventTarget & {
      state: string;
      postMessage: ReturnType<typeof vi.fn>;
    };
    w.state = "installing";
    w.postMessage = vi.fn();
    return w;
  };
  return {
    registration,
    container,
    worker,
    watch: (onReady: (apply: () => void) => void, now = () => 0) =>
      watchForUpdates(
        registration as unknown as ServiceWorkerRegistration,
        container as unknown as ServiceWorkerContainer,
        onReady,
        { now },
      ),
  };
}

describe("watchForUpdates", () => {
  it("offers a version that's already waiting", () => {
    const sw = fakeRegistration();
    const waiting = sw.worker();
    sw.registration.waiting = waiting as unknown as ServiceWorker;
    const onReady = vi.fn();
    sw.watch(onReady);
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("offers a new version once it has installed", () => {
    const sw = fakeRegistration();
    const onReady = vi.fn();
    sw.watch(onReady);
    const next = sw.worker();
    sw.registration.installing = next as unknown as ServiceWorker;
    sw.registration.dispatchEvent(new Event("updatefound"));
    expect(onReady).not.toHaveBeenCalled();
    next.state = "installed";
    next.dispatchEvent(new Event("statechange"));
    expect(onReady).toHaveBeenCalledOnce();
  });

  it("doesn't call a first install an update", () => {
    const sw = fakeRegistration({ controlled: false });
    sw.registration.waiting = sw.worker() as unknown as ServiceWorker;
    const onReady = vi.fn();
    sw.watch(onReady);
    expect(onReady).not.toHaveBeenCalled();
  });

  it("doesn't offer a new registration's first install to a page another still controls", () => {
    // Site data cleared, or the worker unregistered, while a tab it
    // controlled stayed open: the page is the old worker's, and the one
    // this page registered is the same version, installing first.
    const sw = fakeRegistration({ controlled: true, active: false });
    sw.container.controller = {} as ServiceWorker;
    const onReady = vi.fn();
    sw.watch(onReady);
    const first = sw.worker();
    sw.registration.installing = first as unknown as ServiceWorker;
    sw.registration.dispatchEvent(new Event("updatefound"));
    first.state = "installed";
    first.dispatchEvent(new Event("statechange"));
    expect(onReady).not.toHaveBeenCalled();
  });

  it("asks the waiting version to take over, then reloads once", () => {
    const sw = fakeRegistration();
    const waiting = sw.worker();
    sw.registration.waiting = waiting as unknown as ServiceWorker;
    let apply = () => {};
    sw.watch((fn) => {
      apply = fn;
    });
    const reload = vi.fn();
    vi.stubGlobal("location", locationWith({ reload }));
    try {
      apply();
      expect(waiting.postMessage).toHaveBeenCalledWith({
        type: "skip-waiting",
      });
      sw.container.dispatchEvent(new Event("controllerchange"));
      sw.container.dispatchEvent(new Event("controllerchange"));
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reloads at once where another tab already had it take over", () => {
    const sw = fakeRegistration();
    const waiting = sw.worker();
    sw.registration.waiting = waiting as unknown as ServiceWorker;
    let apply = () => {};
    sw.watch((fn) => {
      apply = fn;
    });
    // The other tab's Reload: this page's worker changes under the toast.
    waiting.state = "activated";
    sw.registration.waiting = null;
    sw.container.dispatchEvent(new Event("controllerchange"));
    const reload = vi.fn();
    vi.stubGlobal("location", locationWith({ reload }));
    try {
      apply();
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("checks for a new version when a long-open tab comes back", () => {
    const sw = fakeRegistration();
    let time = 0;
    sw.watch(
      () => {},
      () => time,
    );
    const visible = () => document.dispatchEvent(new Event("visibilitychange"));
    visible();
    expect(sw.registration.update).not.toHaveBeenCalled();
    time = UPDATE_CHECK_MS;
    visible();
    expect(sw.registration.update).toHaveBeenCalledOnce();
    visible();
    expect(sw.registration.update).toHaveBeenCalledOnce();
  });
});
