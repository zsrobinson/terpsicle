// UI test project setup (vitest.config.ts): DOM matchers, a clean DOM
// between tests, and a query client around everything rendered.
import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, vi } from "vitest";

// How long `findBy…` and `waitFor` wait for what they're after: like
// `testTimeout` (vitest.config.ts), a ceiling for a busy runner, not a budget.
// They go on as soon as it's there. At the default second, a whole page that
// took 1.1 s to draw on CI failed a test and stopped a deploy.
configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
});

// A toast that's dismissed or times out leaves sonner a 200 ms timer that
// sets state after it's gone. If a file's last test ends inside that
// window, the timer fires after the DOM is torn down ("window is not
// defined", an unhandled error that fails the run). Let it fire first.
afterAll(() => new Promise<void>((done) => setTimeout(done, 250)));

// In the app, every page renders inside the router's QueryClientProvider
// (src/router.tsx). Tests build their own routers without it, so each render
// and renderHook gets a fresh test client around it here. A test that wants its
// own wraps its tree in QueryClientProvider: the nearest provider wins.
vi.mock("@testing-library/react", async (importOriginal) => {
  const rtl = await importOriginal<typeof import("@testing-library/react")>();
  const { createElement } = await import("react");
  const { QueryClientProvider } = await import("@tanstack/react-query");
  const { createTestQueryClient } = await import("~/state/query/testing");
  type Wrapper = import("react").JSXElementConstructor<{
    children: import("react").ReactNode;
  }>;
  const withClient = (inner: Wrapper | undefined): Wrapper => {
    const client = createTestQueryClient();
    return ({ children }) =>
      createElement(
        QueryClientProvider,
        { client },
        inner ? createElement(inner, null, children) : children,
      );
  };
  const render = ((
    ui: import("react").ReactNode,
    options?: import("@testing-library/react").RenderOptions,
  ) =>
    rtl.render(ui, {
      ...options,
      wrapper: withClient(options?.wrapper),
    })) as typeof rtl.render;
  const renderHook = ((callback, options) =>
    rtl.renderHook(callback, {
      ...options,
      wrapper: withClient(options?.wrapper),
    })) as typeof rtl.renderHook;
  return { ...rtl, render, renderHook };
});

// Times say "ET" on a device whose clock isn't New York's
// (src/hooks/use-eastern-label.ts). Test machines run on UTC; UI tests read
// as a student in College Park would see them. The rule itself is tested in
// src/core (dueTimeLabel, sameClockAsNewYork).
vi.mock("~/hooks/use-eastern-label", () => ({ useEasternLabel: () => false }));

// In a browser `<body>` can't take focus, so `document.body.focus()` leaves
// focus where it is. React counts on that: after a commit that removed the
// focused element, it focuses what had focus before, the body. happy-dom moves
// focus to it, undoing a popup that had just handed focus back.
document.body.focus = () => {};
