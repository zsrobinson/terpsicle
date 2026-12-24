import "fake-indexeddb/auto";
import {
  onlineManager,
  type QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  RouterProvider,
  stringifySearchWith,
  useRouterState,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import type {
  Flags,
  TodoDeleteTaskInput,
  TodoDoneInput,
  TodoHideCourseInput,
  TodoItem,
  TodoListInput,
  TodoListResult,
  TodoSaveTaskInput,
} from "~/core/schema";
import { TodoSearchSchema } from "~/core/schema/todo-url";
import {
  ownTaskDue,
  ownTaskItem,
  TEST_FEED_TOKENS,
  testFeedLink,
} from "~/core/todo";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { useHomeTodo } from "~/features/home/use-home";
import { prefsDb } from "~/features/prefs/save";
import { showSyncedPrefs } from "~/features/prefs/synced-prefs";
import { AppFrame } from "~/features/site/app-frame";
import {
  anOwnTask,
  aPlan,
  aPlanCourse,
  aTodoFeedState,
  aTodoItem,
} from "~/fixtures";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { ApiCallError, type ApiOptions } from "~/server/fns/api";
import { createTestQueryClient } from "~/state/query/testing";
import {
  readSidebarWidth,
  writeSidebarWidth,
} from "~/state/sidebar-width-pref";
import { burstConfetti, flashDone } from "~/ui/confetti";
import { Toaster } from "~/ui/sonner";
import { TabBarItem } from "~/ui/tab-bar-item";
import { TooltipProvider } from "~/ui/tooltip";
import { Route as TodoRoute } from "../../routes/_app/todo.index";
import { clearEdits, clearTyped, stopTask } from "./composer";
import { ConnectPage } from "./connect-page";
import { importWords } from "./file-drop";
import { disconnectElms, resetTodoMutations } from "./todo-mutations";
import { TodoPage } from "./todo-page";
import { setTodoClient, type TodoClient } from "./todo-queries";
import { setTodoDrawerSnap } from "./workbench-store";

// 2026-09-28 is a Monday, and it's noon in New York; the fixture item is
// due Tuesday the 29th at 11:59pm.

vi.mock("~/lib/analytics", async (original) => ({
  ...(await original<typeof import("~/lib/analytics")>()),
  track: vi.fn(),
}));

// The canvas itself is the kit's (~/ui/confetti.test.ts); here, only when
// the bars send it.
vi.mock("~/ui/confetti", async (original) => ({
  ...(await original<typeof import("~/ui/confetti")>()),
  burstConfetti: vi.fn(),
  flashDone: vi.fn(),
}));

const NOW = "2026-09-28T16:00:00.000Z";

/**
 * The routes, over one list that remembers what's saved, as the server
 * does: the weeks are read again once a run of changes settles.
 */
function fakeClient(list: Partial<TodoListResult> = {}) {
  let answer: TodoListResult = {
    feed: aTodoFeedState({ lastSuccessAt: "2026-09-28T15:46:00.000Z" }),
    items: [],
    done: [],
    hidden: [],
    ...list,
  };
  const without = (uids: readonly string[], uid: string) =>
    uids.filter((u) => u !== uid);
  const client = {
    list: vi.fn(async (_range: TodoListInput, _options?: ApiOptions) => answer),
    connect: vi.fn(
      async (): Promise<Awaited<ReturnType<TodoClient["connect"]>>> => {
        answer = { ...answer, feed: aTodoFeedState() };
        return { status: "connected", feed: aTodoFeedState(), items: [] };
      },
    ),
    disconnect: vi.fn(async () => {
      answer = {
        ...answer,
        feed: null,
        items: answer.items.filter((i) => i.source !== "elms"),
      };
      return { status: "disconnected" as const };
    }),
    done: vi.fn(async ({ uid, done }: TodoDoneInput) => {
      const others = without(answer.done, uid);
      answer = { ...answer, done: done ? [...others, uid] : others };
      return { status: "ok" as const };
    }),
    refresh: vi.fn(
      async (): Promise<Awaited<ReturnType<TodoClient["refresh"]>>> => ({
        status: "too-soon",
        feed: answer.feed,
      }),
    ),
    importFile: vi.fn(async () => ({
      status: "imported" as const,
      added: 2,
      skipped: 1,
    })),
    hideCourse: vi.fn(async ({ key, hidden }: TodoHideCourseInput) => {
      const others = without(answer.hidden, key);
      answer = { ...answer, hidden: hidden ? [...others, key] : others };
      return { status: "ok" as const };
    }),
    saveTask: vi.fn(
      async (
        input: TodoSaveTaskInput,
      ): Promise<Awaited<ReturnType<TodoClient["saveTask"]>>> => {
        const item = ownTaskItem({
          uid: input.uid,
          title: input.title.trim(),
          courseCode: input.courseCode,
          ...ownTaskDue(input.dueDate, input.dueTime),
        });
        answer = {
          ...answer,
          items: [...answer.items.filter((i) => i.uid !== item.uid), item],
        };
        return { status: "saved", item };
      },
    ),
    deleteTask: vi.fn(async ({ uid }: TodoDeleteTaskInput) => {
      answer = {
        ...answer,
        items: answer.items.filter((i) => i.uid !== uid),
        done: without(answer.done, uid),
      };
      return { status: "ok" as const };
    }),
    /** What the next `todo/list` answers. */
    answer: (next: Partial<TodoListResult>) => {
      answer = { ...answer, ...next };
    },
  };
  setTodoClient(client as unknown as TodoClient);
  return client;
}

/** The page's query client: a fresh one for each test. */
let queries: QueryClient;

/**
 * The page in a small router (its frame links to the other products), with
 * /todo's own rules for what a link to it keeps.
 */
function wrap(node: ReactNode, at = "/todo") {
  const root = createRootRoute({
    component: () => <AppFrame>{node}</AppFrame>,
  });
  const { validateSearch, search } = TodoRoute.options;
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/todo",
        validateSearch,
        search,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [at] }),
    // As src/router.tsx writes search params (`term=202608`, not quoted).
    stringifySearch: stringifySearchWith(JSON.stringify),
  });
  render(
    <QueryClientProvider client={queries}>
      <TooltipProvider delayDuration={0}>
        <RouterProvider router={router} />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return router;
}

function signedIn(on = true, chat: Flags["chat"] = "off") {
  useAccount.setState({
    status: "signed-in",
    flags: { ...FLAGS_OFF, signIn: true, todo: on, chat },
    user: {
      id: "tstudent",
      name: "Test Student",
      email: "tstudent@terpmail.umd.edu",
      isAdmin: false,
      createdAt: "2026-09-01T00:00:00.000Z",
    },
  });
}

function renderTodo(anchor?: string) {
  return wrap(<TodoPage anchor={anchor} />);
}

/** The page at `/todo`, its week and course from the URL as the route reads them. */
function TodoAtUrl() {
  const search = useRouterState({ select: (s) => s.location.search });
  const { date, course } = TodoSearchSchema.parse(search);
  return <TodoPage anchor={date} course={course} />;
}

function renderTodoRoute(at?: string) {
  return wrap(<TodoAtUrl />, at);
}

/** The workbench's sidebar, at a desktop's width. */
function sidebar() {
  return screen.getByRole("complementary", { name: "Sidebar" });
}

/**
 * Opens Todo's sync from the bar's sync slot, beside the bell: ELMS's and the
 * account's syncs, Sync now, and ELMS's link. A popover, at a desktop's width.
 */
async function openElms(
  user: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> {
  const bar = await screen.findByRole("banner");
  await user.click(await within(bar).findByRole("button", { name: "Sync" }));
  return screen.findByRole("dialog", { name: "Sync" });
}

/**
 * The tooltip a pointer on `el` opens. Tried again, since tooltips hold off
 * for a moment after a popup closes; and found unseen, since one in the
 * panel waits for a layout happy-dom doesn't do.
 */
function tooltipOn(
  user: ReturnType<typeof userEvent.setup>,
  el: HTMLElement,
): Promise<HTMLElement> {
  return waitFor(
    async () => {
      await user.unhover(el);
      await user.hover(el);
      return screen.findByRole("tooltip", { hidden: true }, { timeout: 100 });
    },
    { timeout: 3_000 },
  );
}

/** The fill's width, as the bar draws it. */
function fillOf(bar: HTMLElement): string {
  return (within(bar).getByTestId("progress-fill") as HTMLElement).style.width;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.mocked(track).mockClear();
  vi.mocked(burstConfetti).mockClear();
  vi.mocked(flashDone).mockClear();
  window.localStorage.clear();
  showSyncedPrefs({});
  resetTodoMutations();
  clearTyped();
  clearEdits("own-office-hours-0001");
  queries = createTestQueryClient();
});

afterEach(() => {
  toast.dismiss();
  vi.useRealTimers();
  useAccount.setState({ status: "loading", flags: FLAGS_OFF, user: null });
});

describe("who's looking", () => {
  it("shows the front door when signed out: what Todo does, sign-in and a sample week", async () => {
    const client = fakeClient();
    useAccount.setState({
      status: "signed-out",
      flags: { ...FLAGS_OFF, signIn: true, todo: true },
      user: null,
    });
    renderTodo();
    // The first visit's template: the page's one heading, the product's mark.
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "See what's due",
      }),
    ).toBeVisible();
    expect(screen.getByRole("main")).toContainElement(
      screen.getByRole("heading", {
        level: 1,
        name: "See what's due",
      }),
    );
    expect(document.querySelector('[data-mark="todo"]')).not.toBeNull();
    expect(screen.getByText(/Your assignments from ELMS/)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Sign in with Google" }),
    ).toHaveAttribute("href", expect.stringContaining("return=%2Ftodo"));
    // The example below it in flow, under its "Example" label.
    expect(screen.getByText("Example")).toBeVisible();
    // A picture: nothing in it can be pressed, and no sidebar yet.
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Sidebar" })).toBeNull();
    expect(client.list).not.toHaveBeenCalled();
    // A page you read, like Chat's and Plan's front doors: the footer.
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Privacy" })).toBeVisible();
    expect(
      within(footer).getByRole("link", { name: "About Terpsicle" }),
    ).toBeVisible();
  });

  it("says it's coming when Todo is off", async () => {
    fakeClient();
    signedIn(false);
    renderTodo();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Todo isn't open yet",
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /View schedule/ })).toBeVisible();
  });

  it("says what Todo does on the first visit, with its two ways in", async () => {
    fakeClient({ feed: null });
    signedIn();
    renderTodo();
    const main = await screen.findByRole("main");
    expect(
      await within(main).findByRole("heading", { name: "See what's due" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 1, name: "Sep 28 – Oct 4" }),
    ).toBeVisible();
    // The bar's line, under the week, says there's no link yet.
    expect(
      within(screen.getByRole("banner")).getByText("ELMS isn't connected"),
    ).toBeVisible();
    expect(
      within(main).getByRole("link", { name: "Connect ELMS" }),
    ).toHaveAttribute("href", "/todo/connect");
    const user = userEvent.setup();
    await user.click(within(main).getByRole("button", { name: "Add a task" }));
    const field = screen.getByRole("textbox", { name: "New task" });
    await waitFor(() => expect(field).toHaveFocus());
  });

  it("starts without ELMS from the composer, and offers ELMS at the panel's foot", async () => {
    fakeClient({ feed: null, items: [] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const panel = await screen.findByRole("complementary", { name: "Sidebar" });
    expect(
      within(panel).queryByRole("link", { name: /Connect ELMS/ }),
    ).toBeNull();
    await user.type(
      within(panel).getByRole("textbox", { name: "New task" }),
      "Email my advisor{Enter}",
    );
    const noDate = await screen.findByRole("region", { name: "No date" });
    expect(within(noDate).getByText("Email my advisor")).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "See what's due" }),
    ).toBeNull();
    expect(
      await within(panel).findByRole("link", {
        name: "Connect ELMS to see your assignments",
      }),
    ).toHaveAttribute("href", "/todo/connect");
  });
});

describe("your own tasks, all in weeks not read yet", () => {
  it("shows a quiet week, not the first visit", async () => {
    fakeClient({ feed: null, elsewhere: true });
    signedIn();
    renderTodo();
    expect(
      await screen.findByRole("heading", { name: "Nothing due this week" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "See what's due" }),
    ).toBeNull();
    expect(
      within(sidebar()).getByRole("link", {
        name: "Connect ELMS to see your assignments",
      }),
    ).toBeVisible();
  });
});

describe("connecting", () => {
  it("checks the link's shape here, and never sends a bad one", async () => {
    const client = fakeClient({ feed: null });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const dialog = await openElms(user);
    const input = await screen.findByLabelText("ELMS calendar link");
    expect(input).toHaveAttribute("type", "url");
    expect(input).toHaveAttribute("autocomplete", "off");
    expect(input).toHaveAttribute("spellcheck", "false");
    expect(input).toHaveAttribute("data-private");
    expect(input).toHaveClass("ph-no-capture");
    await user.type(input, "https://example.com/feed.ics");
    await user.click(
      within(dialog).getByRole("button", { name: "Connect ELMS" }),
    );
    // It says what was pasted instead, without repeating it.
    expect(screen.getByText(/^That link isn't from ELMS\./)).toBeVisible();
    expect(screen.queryByText(/example\.com/)).toBeNull();
    expect(client.connect).not.toHaveBeenCalled();
    // It never left the browser, so it stays in the field to fix.
    expect(input).toHaveValue("https://example.com/feed.ics");
  });

  it("sends a feed link once, clears it, and fills in the week", async () => {
    const client = fakeClient({ feed: null });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const link = testFeedLink(TEST_FEED_TOKENS.calendar);
    const dialog = await openElms(user);
    const input = await screen.findByLabelText("ELMS calendar link");
    await user.type(input, link);
    client.answer({ feed: aTodoFeedState(), items: [aTodoItem()] });
    await user.click(
      within(dialog).getByRole("button", { name: "Connect ELMS" }),
    );
    expect(client.connect).toHaveBeenCalledWith({ url: link });
    expect(await screen.findByText("Project 2")).toBeVisible();
    // The popover closes once it's connected.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body.innerHTML).not.toContain(TEST_FEED_TOKENS.calendar);
  });

  it("says why ELMS didn't take it, and tracks only the codes", async () => {
    const client = fakeClient({ feed: null });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const dialog = await openElms(user);
    const input = await screen.findByLabelText("ELMS calendar link");
    client.connect.mockResolvedValueOnce({
      status: "unreachable",
      reason: "timeout",
    });
    await user.type(input, testFeedLink(TEST_FEED_TOKENS.calendar));
    await user.click(
      within(dialog).getByRole("button", { name: "Connect ELMS" }),
    );
    expect(
      await screen.findByText(
        "ELMS took too long to send your calendar. Try again in a minute.",
      ),
    ).toBeVisible();
    expect(track).toHaveBeenCalledWith("todo_connect_result", {
      outcome: "unreachable",
      reason: "timeout",
    });
    client.connect.mockResolvedValueOnce({
      status: "not-a-calendar",
      reason: "http-404",
    });
    await user.type(input, testFeedLink(TEST_FEED_TOKENS.gone));
    await user.click(
      within(dialog).getByRole("button", { name: "Connect ELMS" }),
    );
    expect(
      await screen.findByText(/^ELMS doesn't know that link anymore/),
    ).toBeVisible();
    expect(track).toHaveBeenCalledWith("todo_connect_result", {
      outcome: "not-a-calendar",
      reason: "http-404",
    });
    expect(document.body.innerHTML).not.toContain(TEST_FEED_TOKENS.gone);
  });

  it("says what it's doing while ELMS is asked", async () => {
    const client = fakeClient({ feed: null });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    let answer: (value: { status: "unreachable"; reason: "timeout" }) => void =
      () => {};
    client.connect.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const dialog = await openElms(user);
    const input = await screen.findByLabelText("ELMS calendar link");
    await user.type(input, testFeedLink(TEST_FEED_TOKENS.calendar));
    await user.click(
      within(dialog).getByRole("button", { name: "Connect ELMS" }),
    );
    expect(
      screen.getByRole("button", { name: "Checking ELMS…" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(input).toHaveAttribute("readonly");
    expect(input).toHaveAccessibleDescription(
      /this can take up to half a minute/,
    );
    answer({ status: "unreachable", reason: "timeout" });
    expect(
      await within(dialog).findByRole("button", { name: "Connect ELMS" }),
    ).toBeVisible();
    expect(input).toHaveAccessibleDescription(/^ELMS took too long/);
  });

  it("says why in a note when its popover closed before ELMS answered", async () => {
    const client = fakeClient({ feed: null });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    let answer: (value: { status: "unreachable"; reason: "timeout" }) => void =
      () => {};
    client.connect.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await openElms(user);
    await user.type(
      await screen.findByLabelText("ELMS calendar link"),
      `${testFeedLink(TEST_FEED_TOKENS.calendar)}{Enter}`,
    );
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Open again, it's still checking: no blank form to paste into twice.
    await openElms(user);
    expect(
      await screen.findByRole("button", { name: "Checking ELMS…" }),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    answer({ status: "unreachable", reason: "timeout" });
    expect(await screen.findByText("ELMS didn't connect")).toBeVisible();
    expect(
      screen.getByText(/^ELMS took too long to send your calendar/),
    ).toBeVisible();
  });

  it("says to sign in again when the session's gone", async () => {
    vi.mocked(track).mockClear();
    const client = fakeClient({ feed: null });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    client.connect.mockRejectedValueOnce(new ApiCallError("unauthorized"));
    const dialog = await openElms(user);
    const input = await screen.findByLabelText("ELMS calendar link");
    await user.type(input, testFeedLink(TEST_FEED_TOKENS.calendar));
    await user.click(
      within(dialog).getByRole("button", { name: "Connect ELMS" }),
    );
    expect(
      await screen.findByText(
        "You've been signed out. Sign in again to connect ELMS.",
      ),
    ).toBeVisible();
    client.connect.mockRejectedValueOnce(new ApiCallError("network"));
    await user.type(input, testFeedLink(TEST_FEED_TOKENS.calendar));
    await user.click(
      within(dialog).getByRole("button", { name: "Connect ELMS" }),
    );
    expect(
      await screen.findByText(
        "That didn't go through. Check your connection and try again.",
      ),
    ).toBeVisible();
    // Nobody answered, so the link's still there to send again.
    expect(input).toHaveValue(testFeedLink(TEST_FEED_TOKENS.calendar));
    // Our own server's failures aren't ELMS outcomes.
    expect(track).not.toHaveBeenCalledWith(
      "todo_connect_result",
      expect.anything(),
    );
  });
});

describe("syncing, in the bar", () => {
  it("says under the week when ELMS synced, and the sync slot syncs both and takes a new link", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const bar = await screen.findByRole("banner");
    // BarTitle's pattern: the week, then the line.
    expect(
      within(bar).getByRole("heading", { level: 1, name: "Sep 28 – Oct 4" }),
    ).toBeVisible();
    expect(
      await within(bar).findByText("ELMS synced 14 minutes ago"),
    ).toBeVisible();
    const user = userEvent.setup();
    const settings = await openElms(user);
    // Both syncs: ELMS, and the account's own tasks.
    expect(within(settings).getByText("Synced 14 minutes ago")).toBeVisible();
    expect(within(settings).getByText(/^Up to date /)).toBeVisible();
    const lists = client.list.mock.calls.length;
    await user.click(
      within(settings).getByRole("button", { name: "Sync now" }),
    );
    expect(client.refresh).toHaveBeenCalled();
    // ELMS had nothing new: the account's list is read again anyway.
    await waitFor(() =>
      expect(client.list.mock.calls.length).toBeGreaterThan(lists),
    );
    // The fake answers "too soon".
    expect(
      await within(settings).findByText(
        "We asked ELMS in the last 5 minutes. Try again in a few minutes.",
      ),
    ).toBeVisible();
    // A new link, the same form as connecting, folded until it's asked for.
    expect(within(settings).queryByLabelText("ELMS calendar link")).toBeNull();
    await user.click(
      within(settings).getByRole("button", { name: "Paste a new ELMS link" }),
    );
    const link = testFeedLink(TEST_FEED_TOKENS.calendar);
    await user.type(
      within(settings).getByLabelText("ELMS calendar link"),
      link,
    );
    await user.click(
      within(settings).getByRole("button", { name: "Save the new link" }),
    );
    expect(client.connect).toHaveBeenCalledWith({ url: link });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Disconnecting and files are on /todo/connect.
    await openElms(user);
    expect(
      screen.getByRole("link", { name: "Disconnect or add a file" }),
    ).toHaveAttribute("href", "/todo/connect");
  });

  it("keeps the last sync in view when ELMS fails, and says what's wrong", async () => {
    fakeClient({
      feed: aTodoFeedState({
        lastSuccessAt: "2026-09-28T15:46:00.000Z",
        lastFetchAt: "2026-09-28T15:56:00.000Z",
        lastError: "not-a-calendar",
      }),
      items: [aTodoItem()],
    });
    signedIn();
    renderTodo();
    const bar = await screen.findByRole("banner");
    expect(
      await within(bar).findByText("ELMS last synced 14 minutes ago"),
    ).toBeVisible();
    expect(within(bar).getByRole("button", { name: "Sync" })).toHaveAttribute(
      "data-todo-sync",
      "stale",
    );
    const user = userEvent.setup();
    const settings = await openElms(user);
    expect(
      within(settings).getByText("Last synced 14 minutes ago"),
    ).toBeVisible();
    expect(
      within(settings).getByText(
        /^ELMS didn't send your calendar on the last try\./,
      ),
    ).toBeVisible();
  });

  it("keeps how long ago in view on a phone's narrow bar", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      })),
    );
    try {
      fakeClient({
        feed: aTodoFeedState({
          lastSuccessAt: "2026-09-28T13:00:00.000Z",
          lastFetchAt: "2026-09-28T15:56:00.000Z",
          lastError: "timeout",
        }),
        items: [aTodoItem()],
      });
      signedIn();
      renderTodo();
      const bar = await screen.findByRole("banner");
      // "Last synced", or it reads as healthy; without "ELMS", which would
      // cut it off before "3 hours".
      expect(
        await within(bar).findByText("Last synced 3 hours ago"),
      ).toBeVisible();
      expect(within(bar).getByRole("button", { name: "Sync" })).toHaveAttribute(
        "data-todo-sync",
        "stale",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says when our own server didn't answer Sync now", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const settings = await openElms(user);
    client.refresh.mockRejectedValueOnce(new Error("offline"));
    await user.click(
      within(settings).getByRole("button", { name: "Sync now" }),
    );
    expect(
      await within(settings).findByText(
        "We couldn't reach Terpsicle. Check your connection and try again.",
      ),
    ).toBeVisible();
  });

  it("says it's syncing ELMS in words, not with a spinner", async () => {
    const client = fakeClient({
      feed: aTodoFeedState({ lastSuccessAt: "2026-09-28T15:00:00.000Z" }),
      items: [aTodoItem()],
    });
    let answer: (v: Awaited<ReturnType<TodoClient["refresh"]>>) => void =
      () => {};
    client.refresh.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    signedIn();
    renderTodo();
    expect(await screen.findByText("Syncing ELMS…")).toBeVisible();
    act(() =>
      answer({
        status: "fetched",
        feed: aTodoFeedState({ lastSuccessAt: NOW, lastFetchAt: NOW }),
      }),
    );
    expect(await screen.findByText("ELMS synced just now")).toBeVisible();
  });

  it("tells a screen reader what changed, never what the clock did", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const bar = await screen.findByRole("banner");
    expect(await within(bar).findByText(/^ELMS synced/)).toBeVisible();
    // Opening the page says nothing: ELMS's line, or the save dot's.
    const [spoken, saved] = ["elms", "save"].map((which) => {
      const region = within(bar)
        .getAllByRole("status")
        .find(
          (el) => el.hasAttribute("data-save-status") === (which === "save"),
        );
      if (!region) throw new Error(`no ${which} status`);
      return region;
    }) as [HTMLElement, HTMLElement];
    expect(spoken).toBeEmptyDOMElement();
    expect(saved).toBeEmptyDOMElement();
    // Sync now says what it did, in a region that was there before.
    const user = userEvent.setup();
    const settings = await openElms(user);
    const answer = within(settings).getByRole("status");
    client.refresh.mockResolvedValueOnce({
      status: "fetched",
      feed: aTodoFeedState({ lastSuccessAt: NOW, lastFetchAt: NOW }),
    });
    await user.click(
      within(settings).getByRole("button", { name: "Sync now" }),
    );
    await waitFor(() => expect(answer).toHaveTextContent("Synced just now."));
    // The bar says only what moved: still synced, so nothing.
    expect(spoken).toBeEmptyDOMElement();
    // Going offline, and coming back, are: the save dot says it, once.
    await user.keyboard("{Escape}");
    try {
      act(() => onlineManager.setOnline(false));
      await waitFor(() =>
        expect(saved).toHaveTextContent(
          "Offline, changes are kept on this device",
        ),
      );
      act(() => onlineManager.setOnline(true));
      await waitFor(() =>
        expect(saved).toHaveTextContent("Back online, saved"),
      );
      // ELMS's line never says "Offline": it keeps the time it last read.
      expect(within(bar).queryByText(/Offline/)).toBeNull();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("says when ELMS stopped sharing the link, with the way to a new one, and keeps the week", async () => {
    fakeClient({
      feed: aTodoFeedState({ status: "broken" }),
      items: [aTodoItem()],
    });
    signedIn();
    renderTodo();
    expect(
      await screen.findByText("ELMS stopped sharing your calendar"),
    ).toBeVisible();
    expect(
      within(screen.getByRole("main")).getByText("Project 2"),
    ).toBeVisible();
    expect(
      within(sidebar()).getByRole("link", { name: /Paste a new ELMS link/ }),
    ).toHaveAttribute("href", "/todo/connect");
    const settings = await openElms(userEvent.setup());
    expect(within(settings).getByLabelText("ELMS calendar link")).toBeVisible();
  });

  it("keeps file items without ELMS, and offers to connect it", async () => {
    fakeClient({
      feed: null,
      items: [aTodoItem({ uid: "file-1", source: "file", link: null })],
    });
    signedIn();
    renderTodo();
    const connect = await openElms(userEvent.setup());
    expect(
      within(connect).getByText(/Some deadlines came from a file/),
    ).toBeVisible();
    expect(within(connect).getByLabelText("ELMS calendar link")).toBeVisible();
  });
});

describe("the week", () => {
  // Monday, Sep 28: the week runs to Sunday, Oct 4.
  const items: TodoItem[] = [
    aTodoItem(),
    aTodoItem({
      uid: "event-assignment-2",
      title: "WebAssign 5",
      courseLabel: "MATH240-0201: Introduction to Linear Algebra",
      courseCode: "MATH240",
      sectionCode: "0201",
      dueDate: "2026-10-04",
      dueAt: "2026-10-05T03:59:00.000Z",
    }),
    aTodoItem({
      uid: "event-calendar-event-3",
      title: "Midterm 1",
      kind: "event",
      dueDate: "2026-10-02",
      dueAt: "2026-10-02T17:00:00.000Z",
      link: "https://evil.example.com/phish",
    }),
    aTodoItem({
      uid: "file-1",
      source: "file",
      title: "<b>Quiz</b> & notes",
      courseLabel: "Study group",
      courseCode: null,
      sectionCode: null,
      dueDate: "2026-10-01",
      dueAt: null,
      link: null,
    }),
  ];

  it("keeps the family bar, and focus in the frame, as the account and the week load", async () => {
    fakeClient({ items });
    useAccount.setState({ status: "loading", flags: FLAGS_OFF, user: null });
    wrap(<TodoPage />);
    const bar = await waitFor(() => {
      const found = document.querySelector('[data-slot="app-bar"]');
      if (!found) throw new Error("no bar yet");
      return found;
    });
    // A product's mark in the bar (~/components/product-tabs).
    const schedule = within(
      within(bar as HTMLElement).getByRole("navigation", { name: "Products" }),
    ).getByRole("link", { name: "Schedule" });
    schedule.focus();
    act(() => signedIn());
    expect(await screen.findByText("ELMS synced 14 minutes ago")).toBeVisible();
    // The same bar, not a new one, now holding the week's sync; and focus
    // stayed where it was.
    expect(bar.isConnected).toBe(true);
    expect(
      within(bar as HTMLElement).getByText("ELMS synced 14 minutes ago"),
    ).toBeVisible();
    expect(schedule).toHaveFocus();
  });

  it("is the page's title, Monday to Sunday, with each item on its day", async () => {
    fakeClient({ items });
    signedIn();
    renderTodo();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sep 28 – Oct 4" }),
    ).toBeVisible();
    // The days are the title's sections: h2s under the h1, as the phone's.
    const days = within(screen.getByRole("region", { name: "The week" }))
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(days[0]).toMatch(/^Mon28/);
    expect(days[6]).toMatch(/^Sun4/);
    const sunday = document.getElementById("day-2026-10-04");
    if (!sunday) throw new Error("no Sunday");
    expect(within(sunday).getByText("WebAssign 5")).toBeVisible();
    expect(
      within(sunday).getByRole("heading", { name: /Sunday, Oct 4: 1 due/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("todo-chip")).toHaveLength(4);
  });

  it("marks today, and says an overdue item is overdue, but never a past event", async () => {
    vi.setSystemTime(new Date("2026-10-02T18:00:00.000Z"));
    fakeClient({ items, done: ["event-assignment-2"] });
    signedIn();
    renderTodo();
    // Friday at 2pm: Tuesday's project and this afternoon's midterm are past,
    // and a midterm that's over leaves nothing to do.
    await screen.findByText("Midterm 1");
    const friday = document.getElementById("day-2026-10-02");
    if (!friday) throw new Error("no Friday");
    expect(
      within(friday).getByRole("heading", { name: /^Fri2Today, Oct 2|Today/ }),
    ).toBeInTheDocument();
    // Said in words on the card, not only by its color (RULES §5).
    const overdue = screen
      .getAllByText("Overdue")
      .map(
        (el) => el.closest("li")?.querySelector("[data-private]")?.textContent,
      );
    expect(overdue).toEqual(["Project 2", "<b>Quiz</b> & notes"]);
    const midterm = screen.getByText("Midterm 1").closest("li");
    expect(midterm).toHaveTextContent("1pm");
  });

  it.each([
    ["not in its first minute past", "2026-10-02T17:00:30.000Z", false],
    ["from its second", "2026-10-02T17:01:30.000Z", true],
  ])(
    "calls an item overdue on its card and in its details alike, %s",
    async (_when, now, overdue) => {
      vi.setSystemTime(new Date(now));
      fakeClient({
        items: [
          aTodoItem({
            title: "Lab report",
            dueDate: "2026-10-02",
            dueAt: "2026-10-02T17:00:00.000Z",
          }),
        ],
      });
      signedIn();
      const user = userEvent.setup();
      renderTodo();
      const title = await screen.findByRole("button", { name: "Lab report" });
      const card = title.closest("li");
      if (!card) throw new Error("no card");
      await user.click(title);
      const details = await screen.findByRole("dialog");
      for (const place of [card, details])
        expect(within(place).queryAllByText("Overdue")).toHaveLength(
          overdue ? 1 : 0,
        );
    },
  );

  it("says once that nothing's due, with the way to add a task", async () => {
    fakeClient({ items });
    signedIn();
    renderTodo("2026-12-07");
    const main = await screen.findByRole("main");
    expect(
      await within(main).findByRole("heading", {
        name: "Nothing due the week of Dec 7",
      }),
    ).toBeVisible();
    expect(within(main).queryByTestId("todo-chip")).toBeNull();
    const user = userEvent.setup();
    await user.click(within(main).getByRole("button", { name: "Add a task" }));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "New task" })).toHaveFocus(),
    );
  });

  it("sends you outside when this week is empty, and still says how to add a task", async () => {
    fakeClient({ items: [] });
    signedIn();
    renderTodo();
    const main = await screen.findByRole("main");
    expect(
      await within(main).findByRole("heading", {
        name: "Nothing due this week",
      }),
    ).toBeVisible();
    expect(
      within(main).getByText(
        "Go sit on McKeldin Mall, or add a task of your own.",
      ),
    ).toBeVisible();
  });

  it("says what's due next week when this one has nothing left to come", async () => {
    vi.setSystemTime(new Date("2026-10-04T16:00:00.000Z"));
    fakeClient({
      feed: aTodoFeedState({ lastSuccessAt: "2026-10-04T15:46:00.000Z" }),
      items: [aTodoItem({ title: "Quiz 4", dueDate: "2026-10-05" })],
    });
    signedIn();
    renderTodo();
    const main = await screen.findByRole("main");
    expect(await within(main).findByText("1 due next week.")).toBeVisible();
    expect(
      within(main).getByRole("link", { name: "See next week" }),
    ).toHaveAttribute("href", "/todo?date=2026-10-05");
  });

  it("says when the week didn't load, and tries again", async () => {
    const client = fakeClient({ items });
    client.list.mockRejectedValue(new ApiCallError("bad-response"));
    signedIn();
    renderTodo();
    const main = await screen.findByRole("main");
    expect(
      await within(main).findByText(/^We couldn't load your deadlines/),
    ).toBeVisible();
    // The bar's line says so too, rather than loading for good.
    expect(
      within(screen.getByRole("banner")).getByText(
        "Your deadlines didn't load",
      ),
    ).toBeVisible();
    client.list.mockRestore();
    fakeClient({ items });
    await userEvent
      .setup()
      .click(within(main).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Project 2")).toBeVisible();
  });

  it("moves a week at a time with one group of links in the bar, so each week is a URL", async () => {
    fakeClient({ items });
    signedIn();
    renderTodo("2026-10-07");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Oct 5 – Oct 11" }),
    ).toBeVisible();
    const bar = screen.getByRole("banner");
    const back = within(bar).getByRole("link", { name: "Back a week" });
    expect(back).toHaveAttribute("href", "/todo?date=2026-09-28");
    expect(
      within(bar).getByRole("link", { name: "Ahead a week" }),
    ).toHaveAttribute("href", "/todo?date=2026-10-12");
    const today = within(bar).getByRole("link", { name: "Today" });
    expect(today).toHaveAttribute("href", "/todo");
    // One group of three, and none of them a filled button.
    const group = within(bar).getByRole("navigation", { name: "Weeks" });
    expect(within(group).getAllByRole("link")).toHaveLength(3);
    for (const link of within(group).getAllByRole("link"))
      expect(link).not.toHaveClass("bg-primary");
    // Nothing else of Todo's is in the bar, and there's one view.
    expect(
      within(bar).queryByRole("button", { name: "Add a task" }),
    ).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Todo views" })).toBeNull();
  });

  it("shows Today selected on this week, with nothing to do", async () => {
    fakeClient({ items });
    signedIn();
    renderTodo();
    const bar = await screen.findByRole("banner");
    const today = await within(bar).findByRole("link", { name: "Today" });
    // The group's current segment: filled, and not a way anywhere.
    expect(today).toHaveAttribute("aria-current", "page");
    expect(today).toHaveAttribute("aria-disabled", "true");
    expect(today).not.toHaveAttribute("href");
    // An <a> like Back and Ahead, so the group's borders are the same.
    expect(today.tagName).toBe("A");
  });

  it("asks for the week on screen, and the weeks before and after it", async () => {
    const client = fakeClient({ items });
    signedIn();
    renderTodo("2027-01-06");
    await screen.findByRole("heading", { level: 1, name: /Jan 4 – Jan 10/ });
    for (const [from, to] of [
      ["2027-01-04", "2027-01-10"],
      ["2026-12-28", "2027-01-03"],
      ["2027-01-11", "2027-01-17"],
    ])
      await waitFor(() =>
        expect(client.list).toHaveBeenCalledWith(
          { from, to },
          expect.anything(),
        ),
      );
  });

  it("goes ahead a week from what it has: the next week's already there", async () => {
    const lab = aTodoItem({
      uid: "event-assignment-6",
      title: "Lab 6",
      dueDate: "2026-10-07",
      dueAt: null,
    });
    const client = fakeClient({ items: [...items, lab] });
    signedIn();
    renderTodoRoute();
    await screen.findByRole("heading", { level: 1, name: "Sep 28 – Oct 4" });
    // This week, and the weeks either side of it.
    await waitFor(() => expect(client.list).toHaveBeenCalledTimes(3));
    expect(screen.queryByText("Lab 6")).toBeNull();
    const user = userEvent.setup();
    await user.click(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Ahead a week",
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "Oct 5 – Oct 11" });
    // On the week as it opens, read from the cache: not asked for again.
    expect(screen.getByText("Lab 6")).toBeVisible();
    const asked = (from: string) =>
      client.list.mock.calls.filter(([range]) => range.from === from).length;
    expect(asked("2026-10-05")).toBe(1);
    // The week after it is asked for now, for the next Ahead.
    await waitFor(() => expect(asked("2026-10-12")).toBe(1));
    // Back again: this week, from the cache too.
    await user.click(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Back a week",
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "Sep 28 – Oct 4" });
    expect(screen.getByText("Project 2")).toBeVisible();
    expect(asked("2026-09-28")).toBe(1);
  });

  it("starts on Monday, even for an account that picked Sunday before", async () => {
    showSyncedPrefs({ todo: { weekStart: "sunday" } });
    fakeClient({ items });
    signedIn();
    renderTodo();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sep 28 – Oct 4" }),
    ).toBeVisible();
    expect(screen.queryByRole("radio", { name: "Sunday" })).toBeNull();
  });

  it("renders what professors write as plain text", async () => {
    fakeClient({ items });
    signedIn();
    renderTodo();
    expect(await screen.findByText("<b>Quiz</b> & notes")).toBeVisible();
    expect(document.querySelector("b")).toBeNull();
  });

  it("checks items off on the week, with Undo", async () => {
    const client = fakeClient({ items });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("checkbox", { name: "Done: Midterm 1" }),
    );
    expect(client.done).toHaveBeenCalledWith({
      uid: "event-calendar-event-3",
      done: true,
    });
    expect(track).toHaveBeenCalledWith("todo_item_checked", {
      done: true,
      via: "week",
    });
    expect(await screen.findByText("Marked Midterm 1 done")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(client.done).toHaveBeenLastCalledWith({
      uid: "event-calendar-event-3",
      done: false,
    });
    expect(
      screen.getByRole("checkbox", { name: "Done: Midterm 1" }),
    ).not.toBeChecked();
  });

  it("puts a check back when the server didn't take it", async () => {
    const client = fakeClient({ items });
    client.done.mockRejectedValueOnce(new Error("offline"));
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("checkbox", { name: "Done: Project 2" }),
    );
    expect(await screen.findByText("That didn't save")).toBeVisible();
    expect(
      screen.getByRole("checkbox", { name: "Done: Project 2" }),
    ).not.toBeChecked();
  });

  it("opens an item's details: when, the course, and a link only to ELMS", async () => {
    fakeClient({ items });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const card = await screen.findByRole("button", { name: "Project 2" });
    // A screen reader hears its course and when it's due, too.
    expect(card).toHaveAccessibleDescription(/CMSC216\s*11:59pm/);
    await user.click(card);
    const details = await screen.findByRole("dialog");
    expect(within(details).getByText("Tomorrow · 11:59pm")).toBeVisible();
    expect(within(details).getByText("From ELMS")).toBeVisible();
    expect(
      within(details).getByRole("link", { name: "Open in ELMS" }),
    ).toHaveAttribute(
      "href",
      "https://elms.umd.edu/courses/1300001/assignments/4410001",
    );
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Midterm 1" }));
    // Not an ELMS link: never offered.
    expect(
      within(await screen.findByRole("dialog")).queryByRole("link"),
    ).toBeNull();
  });
});

describe("Home and Todo", () => {
  /** What Home's This week reads: done, of this week's items. */
  function HomeWeek({ today = "2026-09-28" }: { today?: string }) {
    const todo = useHomeTodo(today, true);
    return (
      <output data-testid="home-week">
        {todo.phase === "ready"
          ? todo.items
              .filter((i) => todo.done.has(i.uid))
              .map((i) => i.title)
              .join(", ") || "nothing done"
          : todo.phase}
      </output>
    );
  }

  it.each(["online", "offline"])(
    "keep this week's rows as Saturday starts, %s",
    async (network) => {
      const client = fakeClient({ items: [aTodoItem()] });
      signedIn();
      let turn: (day: string) => void = () => {};
      function Days() {
        const [today, setToday] = useState("2026-10-02");
        turn = setToday;
        return <HomeWeek today={today} />;
      }
      wrap(<Days />);
      const home = await screen.findByTestId("home-week");
      await waitFor(() => expect(home).toHaveTextContent("nothing done"));
      // Next week's answer is a while coming, or can't.
      client.list.mockReturnValue(new Promise(() => {}));
      onlineManager.setOnline(network === "online");
      try {
        act(() => turn("2026-10-03"));
        expect(home).toHaveTextContent("nothing done");
        await act(async () => {});
        expect(home).toHaveTextContent("nothing done");
      } finally {
        onlineManager.setOnline(true);
      }
    },
  );

  it("read one copy of the week: asked for once, and a check on either shows on both at once", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    wrap(
      <>
        <HomeWeek />
        <TodoPage />
      </>,
    );
    const home = await screen.findByTestId("home-week");
    await waitFor(() => expect(home).toHaveTextContent("nothing done"));
    expect(
      client.list.mock.calls.filter(([r]) => r.from === "2026-09-28"),
    ).toHaveLength(1);
    // The server takes its time: both have the check before it answers.
    let answer: () => void = () => {};
    client.done.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve({ status: "ok" });
      }),
    );
    const user = userEvent.setup();
    const box = await screen.findByRole("checkbox", {
      name: "Done: Project 2",
    });
    await user.click(box);
    expect(box).toBeChecked();
    expect(home).toHaveTextContent("Project 2");
    act(() => answer());
    await waitFor(() => expect(client.done).toHaveBeenCalledTimes(1));
    expect(home).toHaveTextContent("Project 2");
  });
});

describe("the week in a narrow window", () => {
  /** A canvas 700 wide, which happy-dom doesn't lay out. */
  const narrow = () =>
    vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.id === "todo-calendar" ? 700 : 0;
      });

  it("is a list that leads with what's late, then today, with what's done of earlier days last", async () => {
    // Saturday: Tuesday's project is late, its quiz is done, and Sunday's
    // lab is to come.
    vi.setSystemTime(new Date("2026-10-03T16:00:00.000Z"));
    fakeClient({
      feed: aTodoFeedState({ lastSuccessAt: "2026-10-03T15:46:00.000Z" }),
      items: [
        aTodoItem(),
        aTodoItem({ uid: "quiz", title: "Quiz 3" }),
        aTodoItem({ uid: "lecture", title: "Lecture 9", kind: "event" }),
        aTodoItem({ uid: "sun", title: "Lab 5", dueDate: "2026-10-04" }),
      ],
      done: ["quiz"],
    });
    signedIn();
    const layout = narrow();
    try {
      renderTodo();
      const today = await screen.findByRole("region", { name: /Today/ });
      expect(within(today).getByText("Nothing due")).toBeVisible();
      const days = [...document.querySelectorAll('[id^="day-"]')];
      expect(days.map((d) => d.id)).toEqual([
        "day-2026-10-03",
        "day-2026-10-04",
        "day-2026-09-29",
      ]);
      const late = screen.getByRole("region", { name: "Overdue" });
      expect(within(late).getByText("Project 2")).toBeVisible();
      expect(within(late).getByText("Tue, 11:59pm")).toBeVisible();
      expect(
        late.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByText("Earlier this week")).toBeVisible();
      const tuesday = document.getElementById("day-2026-09-29");
      expect(tuesday).toHaveTextContent("Quiz 3");
      // An event that's over isn't late: it's under its own day.
      expect(tuesday).toHaveTextContent("Lecture 9");
      expect(late).not.toHaveTextContent("Lecture 9");
      expect(tuesday).not.toHaveTextContent("Project 2");
    } finally {
      layout.mockRestore();
    }
  });

  it("on Monday, still leads with what was missed on Sunday night, in a week with nothing else", async () => {
    vi.setSystemTime(new Date("2026-10-05T04:05:00.000Z"));
    fakeClient({
      feed: aTodoFeedState({ lastSuccessAt: "2026-10-05T04:00:00.000Z" }),
      items: [
        aTodoItem({
          title: "Homework 5",
          dueDate: "2026-10-04",
          dueAt: "2026-10-05T03:59:00.000Z",
        }),
        // Missed on Friday: Sunday was its last day here.
        aTodoItem({ uid: "fri", title: "Essay", dueDate: "2026-10-02" }),
      ],
    });
    signedIn();
    const layout = narrow();
    try {
      renderTodo();
      const late = await screen.findByRole("region", { name: "Overdue" });
      expect(within(late).getByText("Homework 5")).toBeVisible();
      expect(within(late).queryByText("Essay")).toBeNull();
      expect(
        screen.queryByRole("heading", { name: "Nothing due this week" }),
      ).toBeNull();
    } finally {
      layout.mockRestore();
    }
  });

  it("holds every row still while you check down it, until you leave the week", async () => {
    vi.setSystemTime(new Date("2026-10-03T16:00:00.000Z"));
    fakeClient({
      feed: aTodoFeedState({ lastSuccessAt: "2026-10-03T15:46:00.000Z" }),
      items: [
        aTodoItem(),
        aTodoItem({ uid: "wed", title: "Quiz 3", dueDate: "2026-09-30" }),
        aTodoItem({ uid: "sun", title: "Lab 5", dueDate: "2026-10-04" }),
        anOwnTask(),
      ],
    });
    signedIn();
    const layout = narrow();
    const rows = () =>
      screen
        .getAllByRole("checkbox", { name: /^Done: / })
        .map((box) => box.getAttribute("aria-label"));
    try {
      renderTodoRoute();
      const user = userEvent.setup();
      await screen.findByRole("region", { name: "Overdue" });
      const before = rows();
      // Two late, one to come, and the panel's own with no date.
      expect([...before].sort()).toEqual([
        "Done: Email Dr. Kim about the lab",
        "Done: Lab 5",
        "Done: Project 2",
        "Done: Quiz 3",
      ]);
      for (const name of before) {
        const box = screen.getByRole("checkbox", { name: name ?? "" });
        await user.click(box);
        await waitFor(() => expect(box).toBeChecked());
        expect(rows()).toEqual(before);
      }
      // Another week and back: what's done is under its own day.
      await user.click(screen.getByRole("link", { name: "Ahead a week" }));
      await waitFor(() =>
        expect(screen.queryByRole("region", { name: "Overdue" })).toBeNull(),
      );
      await user.click(screen.getByRole("link", { name: "Back a week" }));
      expect(await screen.findByText("Earlier this week")).toBeVisible();
      expect(screen.queryByRole("region", { name: "Overdue" })).toBeNull();
    } finally {
      layout.mockRestore();
    }
  });

  it("says a late item is overdue in the week's own words, not how long ago", async () => {
    fakeClient({
      items: [
        aTodoItem({
          dueDate: "2026-09-28",
          dueAt: "2026-09-28T14:00:00.000Z",
        }),
      ],
    });
    signedIn();
    const layout = narrow();
    try {
      renderTodo();
      const card = await screen.findByRole("button", { name: "Project 2" });
      expect(card).toHaveAccessibleDescription(/Overdue ?10am/);
      expect(screen.queryByText(/^Due .* ago$/)).toBeNull();
    } finally {
      layout.mockRestore();
    }
  });

  it("counts down to what's due today, with the exact time in a tooltip and for a screen reader", async () => {
    fakeClient({
      items: [
        aTodoItem({
          dueDate: "2026-09-28",
          dueAt: "2026-09-28T21:00:00.000Z",
        }),
      ],
    });
    signedIn();
    const layout = narrow();
    try {
      renderTodo();
      const card = await screen.findByRole("button", { name: "Project 2" });
      expect(card).toHaveAccessibleDescription(/Due in 5 hours ?, at 5pm/);
      const user = userEvent.setup();
      const due = screen.getByText("Due in 5 hours");
      expect(await tooltipOn(user, due)).toHaveTextContent("Due today at 5pm");
      // The time is still part of the card: a click on it opens the details.
      await user.click(due);
      expect(
        await screen.findByRole("link", { name: "Open in ELMS" }),
      ).toBeVisible();
    } finally {
      layout.mockRestore();
    }
  });
});

describe("offline", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("says so, and claims nothing's due on a week it hasn't loaded", async () => {
    fakeClient({ items: [aTodoItem()] });
    onlineManager.setOnline(false);
    signedIn();
    renderTodo();
    const bar = await screen.findByRole("banner");
    // The save dot's hollow ring, and its sentence (§6.1): no word in the bar.
    expect(
      await within(bar).findByRole("button", {
        name: "Offline. Keep this page open and your changes save when you're back.",
      }),
    ).toHaveAttribute("data-save-shape", "unsaved");
    expect(within(bar).queryByText("Offline")).toBeNull();
    expect(
      await screen.findByText(/^You're offline\. This week shows once/),
    ).toBeVisible();
    expect(screen.queryByText("Nothing due")).toBeNull();
    expect(screen.queryByText(/nothing due/)).toBeNull();
    // Back online, the week loads by itself.
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText("Project 2")).toBeVisible();
    expect(screen.queryByText(/^You're offline/)).toBeNull();
  });
});

describe("the week's progress in the sidebar", () => {
  const week: TodoItem[] = [
    aTodoItem({ uid: "cmsc-a", dueDate: "2026-09-29" }),
    aTodoItem({ uid: "cmsc-b", title: "Lab 5", dueDate: "2026-10-02" }),
    aTodoItem({ uid: "cmsc-old", title: "Lab 4", dueDate: "2026-09-22" }),
    aTodoItem({
      uid: "math-a",
      title: "WebAssign 5",
      courseLabel: "MATH240-0201: Introduction to Linear Algebra",
      courseCode: "MATH240",
      dueDate: "2026-10-01",
    }),
    aTodoItem({
      uid: "club",
      title: "Robotics build night",
      courseLabel: "Terps Robotics Club",
      courseCode: null,
      sectionCode: null,
      dueDate: "2026-09-30",
      link: null,
    }),
  ];

  it("has a bar for the week and one per course, in words too", async () => {
    fakeClient({ items: week, done: ["cmsc-a", "cmsc-old"] });
    signedIn();
    renderTodo();
    const section = await screen.findByRole("region", { name: "This week" });
    const all = await within(section).findByRole("progressbar", {
      name: "This week, every course",
    });
    expect(all).toHaveAttribute("aria-valuetext", "1 of 4 done");
    expect(fillOf(all)).toBe("25%");
    const courses = within(section).getByRole("list", { name: "Courses" });
    const cmsc = within(courses).getByRole("listitem", { name: "CMSC216" });
    expect(within(cmsc).getByText(/^1 of 2/)).toBeVisible();
    expect(
      within(cmsc).getByRole("progressbar", { name: "CMSC216 this week" }),
    ).toHaveAttribute("aria-valuetext", "1 of 2 done");
    // No stacked columns of past weeks.
    expect(within(section).queryByRole("img")).toBeNull();
  });

  it("fills the bars as things are checked off, and says so when all's done", async () => {
    fakeClient({ items: week, done: ["cmsc-a"] });
    signedIn();
    renderTodo();
    const section = await screen.findByRole("region", { name: "This week" });
    const cmsc = await within(section).findByRole("progressbar", {
      name: "CMSC216 this week",
    });
    expect(fillOf(cmsc)).toBe("50%");
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "Done: Lab 5" }));
    expect(fillOf(cmsc)).toBe("100%");
    expect(cmsc).toHaveAttribute("aria-valuetext", "All 2 done");
    const row = within(section).getByRole("listitem", { name: "CMSC216" });
    expect(within(row).getByText(/^2 of 2/)).toBeVisible();
    expect(
      within(section).getByRole("progressbar", {
        name: "This week, every course",
      }),
    ).toHaveAttribute("aria-valuetext", "2 of 4 done");
    // It slides, unless Reduce Motion is on.
    expect(within(cmsc).getByTestId("progress-fill")).toHaveClass(
      "transition-[width]",
      "motion-reduce:transition-none",
    );
  });

  it("sends confetti off a course's bar as its last check fills it, and the week's as the week's does", async () => {
    fakeClient({ items: week, done: ["cmsc-a", "club"] });
    signedIn();
    renderTodo();
    const section = await screen.findByRole("region", { name: "This week" });
    const cmsc = await within(section).findByRole("progressbar", {
      name: "CMSC216 this week",
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "Done: Lab 5" }));
    // As the fill gets to the end (about a third of a second; room for a
    // slow run): a course's few, in its colors.
    await waitFor(() => expect(burstConfetti).toHaveBeenCalledTimes(1), {
      timeout: 3_000,
    });
    expect(burstConfetti).toHaveBeenCalledWith(
      cmsc,
      expect.arrayContaining([
        expect.objectContaining({ token: expect.stringMatching(/-dot$/) }),
      ]),
      "small",
    );
    // The last of the week: one burst, the week's, from the week's bar,
    // in every course's color by its share of the week.
    await user.click(
      screen.getByRole("checkbox", { name: "Done: WebAssign 5" }),
    );
    const all = within(section).getByRole("progressbar", {
      name: "This week, every course",
    });
    await waitFor(() => expect(burstConfetti).toHaveBeenCalledTimes(2), {
      timeout: 3_000,
    });
    expect(burstConfetti).toHaveBeenLastCalledWith(
      all,
      expect.arrayContaining([
        expect.objectContaining({ weight: 2 }),
        expect.objectContaining({ weight: 1 }),
      ]),
      "large",
    );
    await new Promise((r) => setTimeout(r, 600));
    expect(burstConfetti).toHaveBeenCalledTimes(2);
  });

  it("sends no confetti for a week that opens done, or a total that shrinks to meet it", async () => {
    fakeClient({
      items: week,
      done: ["cmsc-a", "cmsc-b", "math-a", "club"],
    });
    signedIn();
    renderTodo();
    const section = await screen.findByRole("region", { name: "This week" });
    expect(
      await within(section).findByRole("progressbar", {
        name: "This week, every course",
      }),
    ).toHaveAttribute("aria-valuetext", "All 4 done");
    await new Promise((r) => setTimeout(r, 600));
    expect(burstConfetti).not.toHaveBeenCalled();
    // Hiding the one course with something left finishes nothing.
    fakeClient({ items: week, done: ["cmsc-a", "cmsc-b", "club"] });
    await act(() => queries.invalidateQueries());
    await waitFor(() =>
      expect(
        within(section).getByRole("progressbar", {
          name: "This week, every course",
        }),
      ).toHaveAttribute("aria-valuetext", "3 of 4 done"),
    );
    const user = userEvent.setup();
    await user.click(
      within(section).getByRole("button", { name: "MATH240 options" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Hide MATH240" }),
    );
    expect(
      within(section).getByRole("progressbar", {
        name: "This week, every course",
      }),
    ).toHaveAttribute("aria-valuetext", "All 3 done");
    await new Promise((r) => setTimeout(r, 600));
    expect(burstConfetti).not.toHaveBeenCalled();
  });

  it("flashes the week's row instead of confetti under Reduce Motion", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      })),
    );
    try {
      fakeClient({ items: week, done: ["cmsc-a", "cmsc-b", "club"] });
      signedIn();
      renderTodo();
      const section = await screen.findByRole("region", { name: "This week" });
      const all = await within(section).findByRole("progressbar", {
        name: "This week, every course",
      });
      await waitFor(() => expect(all).toHaveAttribute("aria-valuenow", "3"));
      const user = userEvent.setup();
      await user.click(
        screen.getByRole("checkbox", { name: "Done: WebAssign 5" }),
      );
      expect(flashDone).toHaveBeenCalledWith(all.parentElement);
      await new Promise((r) => setTimeout(r, 600));
      expect(burstConfetti).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("follows the week on screen", async () => {
    fakeClient({ items: week, done: ["cmsc-old"] });
    signedIn();
    renderTodo("2026-09-22");
    const section = await screen.findByRole("region", {
      name: "Week of Sep 21",
    });
    expect(
      await within(section).findByRole("progressbar", {
        name: "Week of Sep 21, every course",
      }),
    ).toHaveAttribute("aria-valuetext", "Done");
  });

  it("narrows the week to a course and back, from its row", async () => {
    fakeClient({ items: week });
    signedIn();
    renderTodoRoute();
    const user = userEvent.setup();
    const course = await screen.findByRole("button", { name: "MATH240" });
    // The way back is only there while there's something to go back from.
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
    await user.click(course);
    expect(course).toHaveAttribute("aria-pressed", "true");
    expect(
      screen
        .getAllByTestId("todo-chip")
        .map((c) => c.querySelector("[data-private]")?.textContent),
    ).toEqual(["WebAssign 5"]);
    // The counts are still the whole week's.
    expect(
      screen.getByRole("progressbar", { name: "This week, every course" }),
    ).toHaveAttribute("aria-valuetext", "0 of 4 done");
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getAllByTestId("todo-chip")).toHaveLength(4);
    expect(course).toHaveAttribute("aria-pressed", "false");
  });

  it("adds to the course it's narrowed to, and shows the rest for a task of another", async () => {
    const client = fakeClient({ items: week });
    signedIn();
    const router = renderTodoRoute("/todo?course=MATH240");
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await screen.findByRole("button", { name: "Show all" });
    await user.type(field, "Buy a calculator fri{Enter}");
    expect(client.saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ courseCode: "MATH240" }),
    );
    expect(router.state.location.search).toEqual({ course: "MATH240" });
    await user.type(field, "Lab writeup fri cmsc216{Enter}");
    expect(client.saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ courseCode: "CMSC216" }),
    );
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(await screen.findByText("Lab writeup")).toBeVisible();
  });

  it("keeps the course in the URL: Back undoes it, and another week keeps it", async () => {
    fakeClient({ items: week });
    signedIn();
    const router = renderTodoRoute();
    const user = userEvent.setup();
    const course = await screen.findByRole("button", { name: "MATH240" });
    await user.click(course);
    expect(router.state.location.search).toEqual({ course: "MATH240" });
    expect(screen.getAllByTestId("todo-chip")).toHaveLength(1);
    act(() => router.history.back());
    await waitFor(() =>
      expect(screen.getAllByTestId("todo-chip")).toHaveLength(4),
    );
    expect(course).toHaveAttribute("aria-pressed", "false");
    act(() => router.history.forward());
    await waitFor(() => expect(course).toHaveAttribute("aria-pressed", "true"));
    // Moving the week, by its links or its keys, stays on the course.
    await user.click(screen.getByRole("link", { name: "Ahead a week" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        date: "2026-10-05",
        course: "MATH240",
      }),
    );
    await user.keyboard("t");
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ course: "MATH240" }),
    );
  });

  it("keeps the course on any link that moves the week, but not on one to a day or from another page", async () => {
    fakeClient({ items: week });
    signedIn();
    const router = wrap(
      <>
        <TodoAtUrl />
        <Link to="/todo" search={{ date: "2026-10-05" }}>
          Some week
        </Link>
        <Link to="/todo" search={{ day: "2026-09-29" }}>
          Some day
        </Link>
        <TabBarItem
          to="/todo"
          label="Tab"
          tooltip="View todos"
          icon={null}
          current={false}
        />
      </>,
      "/todo?course=MATH240",
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Some week" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        date: "2026-10-05",
        course: "MATH240",
      }),
    );
    // What's due on a day is every course's, by a link or the bell's way.
    await user.click(screen.getByRole("link", { name: "Some day" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ day: "2026-09-29" }),
    );
    act(() => router.history.back());
    await waitFor(() =>
      expect(router.state.location.search).toHaveProperty("course", "MATH240"),
    );
    await act(() => router.navigate({ href: "/todo?day=2026-09-29" }));
    expect(router.state.location.search).toEqual({ day: "2026-09-29" });
    // Narrowing the week a day's link opened.
    await user.click(await screen.findByRole("button", { name: "MATH240" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        day: "2026-09-29",
        course: "MATH240",
      }),
    );
    // A product's tab opens Todo afresh, here and from a page with a
    // `course` of its own (an instructor's reviews).
    for (const at of [null, "/reviews/goldman-aaron?course=MATH240"]) {
      if (at) await act(async () => router.history.push(at));
      expect(screen.getByRole("link", { name: "Tab" })).toHaveAttribute(
        "href",
        "/todo",
      );
      for (const tab of document.querySelectorAll("[data-product-tab=todo]"))
        expect(tab).toHaveAttribute("href", "/todo");
    }
    expect(
      document.querySelectorAll("[data-product-tab=todo]").length,
    ).toBeGreaterThan(0);
  });

  it("opens on the course a link names, and ignores one it doesn't know", async () => {
    fakeClient({ items: week });
    signedIn();
    const router = renderTodoRoute("/todo?course=Terps%20Robotics%20Club");
    expect(
      await screen.findByRole("button", { name: "Terps Robotics Club" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByTestId("todo-chip")).toHaveLength(1);
    act(() => router.history.push("/todo?course=BASKET101"));
    await waitFor(() =>
      expect(screen.getAllByTestId("todo-chip")).toHaveLength(4),
    );
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
  });

  it("hides a course with Undo, and shows it again from its row", async () => {
    const client = fakeClient({ items: week });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", {
        name: "Terps Robotics Club options",
      }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Hide Terps Robotics Club" }),
    );
    expect(client.hideCourse).toHaveBeenCalledWith({
      key: "Terps Robotics Club",
      hidden: true,
    });
    expect(screen.queryByText("Robotics build night")).toBeNull();
    // Hidden items count in nothing.
    expect(
      screen.getByRole("progressbar", { name: "This week, every course" }),
    ).toHaveAttribute("aria-valuetext", "0 of 3 done");
    expect(await screen.findByText("Hid Terps Robotics Club")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(client.hideCourse).toHaveBeenLastCalledWith({
      key: "Terps Robotics Club",
      hidden: false,
    });
    expect(await screen.findByText("Robotics build night")).toBeVisible();
  });

  it("starts with the courses hidden on the account, each one a button away", async () => {
    const client = fakeClient({ items: week, hidden: ["MATH240"] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const row = await screen.findByRole("listitem", { name: "MATH240" });
    expect(within(row).getByText("Hidden")).toBeVisible();
    expect(screen.queryByText("WebAssign 5")).toBeNull();
    // Named for what a press does; it's no toggle.
    const show = within(row).getByRole("button", { name: "Show MATH240" });
    expect(show).not.toHaveAttribute("aria-pressed");
    await user.click(show);
    expect(client.hideCourse).toHaveBeenCalledWith({
      key: "MATH240",
      hidden: false,
    });
    expect(await screen.findByText("WebAssign 5")).toBeVisible();
  });

  it("gives a cross-listed course hidden by its other code a row to show it again", async () => {
    const client = fakeClient({
      items: [
        aTodoItem({
          uid: "crosslisted",
          title: "Lab 4",
          courseLabel: "CMSC216/ENEE222-0101: Systems",
          courseCode: "CMSC216",
          dueDate: "2026-09-30",
        }),
        // Yours, under the first code alone: not hidden, and counted.
        anOwnTask({
          uid: "own-dated-000001",
          title: "Ask about lab 4",
          courseCode: "CMSC216",
          dueDate: "2026-09-30",
        }),
      ],
      hidden: ["ENEE222"],
    });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const row = await screen.findByRole("listitem", { name: "ENEE222" });
    expect(within(row).getByText("Hidden")).toBeVisible();
    expect(screen.queryByText("Lab 4")).toBeNull();
    expect(
      within(sidebar()).getByRole("progressbar", { name: "CMSC216 this week" }),
    ).toHaveAttribute("aria-valuetext", "0 of 1 done");
    await user.click(within(row).getByRole("button", { name: "Show ENEE222" }));
    expect(client.hideCourse).toHaveBeenCalledWith({
      key: "ENEE222",
      hidden: false,
    });
    expect(await screen.findByText("Lab 4")).toBeVisible();
    expect(screen.queryByRole("listitem", { name: "ENEE222" })).toBeNull();
  });

  it("links each course to its chat room while Chat is on, with Chat's mark", async () => {
    fakeClient({ items: week });
    signedIn(true, "on");
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "CMSC216 options" }),
    );
    const link = await screen.findByRole("menuitem", { name: "View chat" });
    expect(link).toHaveAttribute("href", "/chat/CMSC216/everyone");
    expect(link.querySelector('[data-mark="chat"]')).not.toBeNull();
  });

  it("links each course to its details in Schedule, in the term its work is in", async () => {
    fakeClient({ items: week });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "CMSC216 options" }),
    );
    const link = await screen.findByRole("menuitem", { name: "View schedule" });
    expect(link).toHaveAttribute(
      "href",
      "/schedule/course/CMSC216?tab=courses&term=202608",
    );
    expect(link.querySelector('[data-mark="schedule"]')).not.toBeNull();
  });

  it("has no chat links while Chat is off", async () => {
    fakeClient({ items: week });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "CMSC216 options" }),
    );
    await screen.findByRole("menuitem", { name: "Hide CMSC216" });
    expect(screen.queryByRole("menuitem", { name: "View chat" })).toBeNull();
  });

  it("links the week to its classes in Schedule", async () => {
    fakeClient({ items: week });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Todo options" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "View schedule" }),
    ).toHaveAttribute("href", "/schedule?term=202608");
  });
});

describe("the sidebar's width", () => {
  it("is the workbenches' one width, dragged or keyed, and kept", async () => {
    // Saved where every workbench keeps it, the scheduler's prefs.
    await writeSidebarWidth(prefsDb(), 400);
    fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const handle = await screen.findByRole("separator", {
      name: "Sidebar width",
    });
    expect(handle).toHaveAttribute("aria-controls", "todo-sidebar");
    expect(handle).toHaveAttribute("aria-valuenow", "400");
    const user = userEvent.setup();
    handle.focus();
    await user.keyboard("{ArrowRight}");
    expect(handle).toHaveAttribute("aria-valuenow", "416");
    expect(window.localStorage.getItem("terpsicle:sidebar-width")).toBe("416");
    expect(
      document.documentElement.style.getPropertyValue("--sidebar-width"),
    ).toBe("416px");
    await waitFor(async () =>
      expect(await readSidebarWidth(prefsDb())).toBe(416),
    );
  });
});

describe("the composer", () => {
  it("is one line that shows its key, Q, until you're in it", async () => {
    fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const form = await screen.findByRole("form", { name: "Add a task" });
    expect(within(form).getByText("Q")).toBeVisible();
    expect(within(form).queryByRole("button")).toBeNull();
    await user.keyboard("q");
    const field = within(form).getByRole("textbox", { name: "New task" });
    await waitFor(() => expect(field).toHaveFocus());
    expect(
      await within(form).findByRole("button", { name: "Due: No date" }),
    ).toBeVisible();
    expect(
      within(form).getByRole("button", { name: "Add task" }),
    ).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(within(form).queryByRole("button")).toBeNull();
  });

  it("reads the date, time and course as they're typed, and adds the task", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    expect(field).toHaveAttribute("data-private");
    await user.type(field, "PS3 due tomorrow 11:59pm cmsc216");
    // How it was read, under the field and to a screen reader.
    const form = screen.getByRole("form", { name: "Add a task" });
    expect(field).toHaveAccessibleDescription(
      "Due: Tue, Sep 29, 11:59pm. CMSC216.",
    );
    expect(
      within(form).getByRole("button", { name: "Due: Tue, Sep 29, 11:59pm" }),
    ).toBeVisible();
    expect(
      within(form).getByRole("combobox", { name: "Course" }),
    ).toHaveTextContent("CMSC216");
    // And where it'll go, on the week: not a task yet, so nothing to check.
    expect(screen.getByText("PS3")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Done: PS3" })).toBeNull();
    await user.keyboard("{Enter}");
    expect(client.saveTask).toHaveBeenCalledWith({
      uid: expect.stringMatching(/^own-/),
      title: "PS3",
      courseCode: "CMSC216",
      dueDate: "2026-09-29",
      dueTime: 23 * 60 + 59,
    });
    // Counted without the words.
    expect(track).toHaveBeenCalledWith("todo_task_added", {
      date: true,
      time: true,
      course: true,
      typed: true,
    });
    // The field's ready for the next one, and the task is on its day.
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
    expect(
      await screen.findByRole("checkbox", { name: "Done: PS3" }),
    ).toBeVisible();
  });

  it("shows a course with nothing due yet in the color its first task gives it", async () => {
    const plan = aPlan({ courses: [aPlanCourse({ courseCode: "CMSC351" })] });
    const { plans } = await prefsDb();
    await plans.put(plan);
    onTestFinished(() => plans.delete(plan.id));
    fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await user.type(field, "Problem set tomorrow cmsc351");
    /** The dot beside the course's code. */
    const dotIn = (el: HTMLElement) =>
      el.querySelector<HTMLElement>('[style*="background-color"]')?.style
        .backgroundColor;
    const picker = screen.getByRole("combobox", { name: "Course" });
    await waitFor(() => expect(dotIn(picker)).toMatch(/^var\(--/));
    const color = dotIn(picker);
    await user.keyboard("{Enter}");
    const row = await within(sidebar()).findByRole("button", {
      name: "CMSC351",
    });
    expect(dotIn(row.closest("li") ?? row)).toBe(color);
  });

  it("takes a picked day or course over the words, which leave the title", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await user.type(field, "Lab writeup friday 3pm");
    await user.click(
      screen.getByRole("button", { name: "Due: Fri, Oct 2, 3pm" }),
    );
    const picker = await screen.findByRole("dialog", { name: "Due" });
    // The month opens on its day, and the arrows go from there.
    await waitFor(() =>
      expect(
        within(picker).getByRole("button", { name: "Friday, Oct 2" }),
      ).toHaveFocus(),
    );
    await user.click(
      within(picker).getByRole("button", { name: "Saturday, Oct 3" }),
    );
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveValue("Lab writeup 3pm");
    expect(field).toHaveAccessibleDescription(
      "Due: Sat, Oct 3, 3pm. No course.",
    );
    await user.keyboard("{Enter}");
    expect(client.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Lab writeup",
        dueDate: "2026-10-03",
        dueTime: 15 * 60,
      }),
    );
  });

  it("puts words it read wrong back in the title", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await user.type(field, "Read the Sun Also Rises sun");
    await user.click(screen.getByRole("button", { name: "Due: Sun, Oct 4" }));
    await user.click(await screen.findByRole("button", { name: "No date" }));
    await waitFor(() => expect(field).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Add task" }));
    expect(client.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Read the Sun Also Rises sun",
        dueDate: null,
      }),
    );
  });

  it("keeps a task due when a time is picked over one in the words", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    // It's Monday noon: 5pm is today's, and 9am is tomorrow's.
    await user.type(field, "Call the bursar 5pm");
    await user.click(
      screen.getByRole("button", { name: "Due: Mon, Sep 28, 5pm" }),
    );
    fireEvent.change(await screen.findByLabelText("Time"), {
      target: { value: "09:00" },
    });
    expect(field).toHaveValue("Call the bursar");
    expect(field).toHaveAccessibleDescription(/^Due: Tue, Sep 29, 9am/);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Add task" }));
    expect(client.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({ dueDate: "2026-09-29", dueTime: 9 * 60 }),
    );
  });

  it("finds the day again as a time is corrected, until a day is picked", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await user.type(field, "Call the bursar");
    await user.click(screen.getByRole("button", { name: "Due: No date" }));
    const time = await screen.findByLabelText("Time");
    const pickTime = (value: string) =>
      fireEvent.change(time, { target: { value } });
    // It's Monday noon. AM first, which has passed, then PM.
    pickTime("05:30");
    expect(field).toHaveAccessibleDescription(/^Due: Tue, Sep 29, 5:30am/);
    pickTime("17:30");
    expect(field).toHaveAccessibleDescription(/^Due: Mon, Sep 28, 5:30pm/);
    pickTime("05:30");
    expect(field).toHaveAccessibleDescription(/^Due: Tue, Sep 29, 5:30am/);
    // A day picked stays, whatever the time.
    await user.click(screen.getByRole("button", { name: "Tomorrow" }));
    await user.click(
      screen.getByRole("button", { name: "Due: Tue, Sep 29, 5:30am" }),
    );
    fireEvent.change(await screen.findByLabelText("Time"), {
      target: { value: "17:30" },
    });
    expect(field).toHaveAccessibleDescription(/^Due: Tue, Sep 29, 5:30pm/);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Add task" }));
    expect(client.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({ dueDate: "2026-09-29", dueTime: 17 * 60 + 30 }),
    );
  });

  it("picks any day Todo keeps, a year ahead, and says when the words are past it", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await user.type(field, "Final may 12");
    await user.click(screen.getByRole("button", { name: "Due: Wed, May 12" }));
    expect(
      await screen.findByRole("button", { name: "Wednesday, May 12" }),
    ).toBeEnabled();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(field).toHaveFocus());
    // Too far: nothing's sent, and what was typed is still there to change.
    await user.clear(field);
    await user.type(field, "Final may 12 2028{Enter}");
    expect(
      await screen.findByText(
        "Todo keeps dates from a month back to a year ahead",
      ),
    ).toBeVisible();
    expect(client.saveTask).not.toHaveBeenCalled();
    expect(field).toHaveValue("Final may 12 2028");
  });

  it("puts the words back when Todo's full, unless there are new ones", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    client.saveTask.mockResolvedValue({ status: "too-many" });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await user.type(field, "Essay draft fri 5pm{Enter}");
    expect(
      await screen.findByText("You have 500 tasks, the most Todo keeps"),
    ).toBeVisible();
    expect(field).toHaveValue("Essay draft fri 5pm");
    // Something else typed before the answer stays.
    let answer: () => void = () => {};
    client.saveTask.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve({ status: "too-many" });
      }),
    );
    await user.type(field, "{Enter}");
    expect(field).toHaveValue("");
    await user.type(field, "Quiz");
    await act(async () => answer());
    expect(field).toHaveValue("Quiz");
  });

  it("says where a task went when it's in another week, with the way there", async () => {
    fakeClient({ items: [aTodoItem()] });
    signedIn();
    const router = renderTodoRoute();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    // In this week: it shows up in front of you, so nothing's said.
    await user.type(field, "Email my TA fri{Enter}");
    expect(screen.queryByText(/^Added for/)).toBeNull();
    await user.type(field, "Essay draft next fri 5pm{Enter}");
    expect(
      await screen.findByText("Added for Friday, Oct 9 at 5pm"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ date: "2026-10-09" }),
    );
    expect(await screen.findByText("Essay draft")).toBeVisible();
  });

  it("adds to a day clicked on the week, right there", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Add a task on Wed, Sep 30" }),
    );
    const form = await screen.findByRole("dialog", {
      name: "Add a task on Wed, Sep 30",
    });
    const field = within(form).getByRole("textbox", { name: "New task" });
    await waitFor(() => expect(field).toHaveFocus());
    expect(
      within(form).getByRole("button", { name: "Due: Wed, Sep 30" }),
    ).toBeVisible();
    // A time goes with the day; a day in the words is the day.
    await user.keyboard("Lab writeup 3pm");
    expect(field).toHaveAccessibleDescription(/^Due: Wed, Sep 30, 3pm/);
    await user.keyboard("{Enter}");
    expect(client.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Lab writeup",
        dueDate: "2026-09-30",
        dueTime: 15 * 60,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("Lab writeup")).toBeVisible();
  });

  describe("a press outside", () => {
    async function start() {
      const client = fakeClient({ items: [aTodoItem()] });
      signedIn();
      renderTodo();
      const user = userEvent.setup();
      const panel = await screen.findByRole("form", { name: "Add a task" });
      const field = within(panel).getByRole("textbox", { name: "New task" });
      const outside = await screen.findByText("Your tasks");
      const day = (name: string) =>
        user.click(
          screen.getByRole("button", { name: `Add a task on ${name}` }),
        );
      const onDay = (name: string) =>
        screen.findByRole("dialog", { name: `Add a task on ${name}` });
      return { client, user, panel, field, outside, day, onDay };
    }

    it("folds the panel's form and keeps the words, for it and for a day", async () => {
      const { client, user, panel, field, outside, day, onDay } = await start();
      await user.type(field, "Lab writeup fri 3pm");
      await user.click(outside);
      expect(within(panel).queryByRole("button")).toBeNull();
      expect(field).toHaveValue("Lab writeup fri 3pm");
      expect(screen.queryByTestId("todo-draft")).toBeNull();
      await user.click(field);
      expect(
        within(panel).getByRole("button", { name: "Due: Fri, Oct 2, 3pm" }),
      ).toBeVisible();
      // The day clicked is the day; the rest is as it was.
      await day("Wed, Sep 30");
      const form = await onDay("Wed, Sep 30");
      expect(within(form).getByRole("textbox")).toHaveValue("Lab writeup 3pm");
      expect(
        within(form).getByRole("button", { name: "Due: Wed, Sep 30, 3pm" }),
      ).toBeVisible();
      await user.click(within(form).getByRole("button", { name: "Add task" }));
      expect(client.saveTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Lab writeup",
          dueDate: "2026-09-30",
          dueTime: 15 * 60,
        }),
      );
      // Added, so there's nothing to bring back.
      await waitFor(() => expect(field).toHaveValue(""));
    });

    it("keeps a day's words too, and Escape clears them", async () => {
      const { user, panel, field, outside, day, onDay } = await start();
      await day("Wed, Sep 30");
      await onDay("Wed, Sep 30");
      await user.keyboard("Lab writeup");
      await user.click(outside);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await user.click(field);
      expect(field).toHaveValue("Lab writeup");
      expect(
        within(panel).getByRole("button", { name: "Due: Wed, Sep 30" }),
      ).toBeVisible();
      await user.keyboard("{Escape}");
      expect(field).toHaveValue("");
      expect(within(panel).queryByRole("button")).toBeNull();
      // Nothing typed on a day leaves nothing behind, the day included.
      await day("Thu, Oct 1");
      await onDay("Thu, Oct 1");
      await user.click(outside);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await user.click(field);
      expect(
        within(panel).getByRole("button", { name: "Due: No date" }),
      ).toBeVisible();
      await day("Wed, Sep 30");
      await onDay("Wed, Sep 30");
      await user.keyboard("Lab writeup{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(field).toHaveValue("");
    });

    it("isn't one in the pickers, even before any words", async () => {
      const { user, panel, field } = await start();
      await user.click(field);
      await user.click(
        within(panel).getByRole("button", { name: "Due: No date" }),
      );
      const picker = await screen.findByRole("dialog", { name: "Due" });
      await user.click(
        within(picker).getByRole("button", { name: "Tomorrow" }),
      );
      await waitFor(() => expect(field).toHaveFocus());
      expect(
        within(panel).getByRole("button", { name: "Due: Tue, Sep 29" }),
      ).toBeVisible();
    });
  });

  it("takes a task off again when it didn't save, and says so", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    client.saveTask.mockRejectedValueOnce(new Error("offline"));
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.type(
      await screen.findByRole("textbox", { name: "New task" }),
      "Buy a lab coat tomorrow{Enter}",
    );
    expect(await screen.findByText("That task didn't save")).toBeVisible();
    expect(screen.queryByText("Buy a lab coat")).toBeNull();
  });

  it("puts the words back when you've been signed out, and doesn't blame the connection", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    client.saveTask.mockRejectedValueOnce(new ApiCallError("unauthorized"));
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const field = await screen.findByRole("textbox", { name: "New task" });
    await user.type(field, "Buy a lab coat tomorrow{Enter}");
    expect(
      await screen.findByText("You're signed out, so that task didn't save"),
    ).toBeVisible();
    expect(screen.queryByText(/Check your connection/)).toBeNull();
    expect(field).toHaveValue("Buy a lab coat tomorrow");

    // In its own tab: this page's words are in its memory, and nowhere else.
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(open).toHaveBeenCalledWith("/signin?return=%2Ftodo", "_blank");
    open.mockRestore();
    expect(field).toHaveValue("Buy a lab coat tomorrow");
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps a change to a task when you've been signed out", async () => {
    const lab = anOwnTask();
    const client = fakeClient({ items: [lab] });
    client.saveTask.mockRejectedValueOnce(new ApiCallError("unauthorized"));
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const open = async () => {
      await user.click(await screen.findByRole("button", { name: lab.title }));
      return screen.findByRole("textbox", { name: "Title" });
    };
    await user.type(await open(), ", room 2{Enter}");
    await screen.findByText("You're signed out, so that task didn't save");
    const title = await open();
    expect(title).toHaveValue(`${lab.title}, room 2`);
    await user.keyboard("{Escape}");
  });

  it("says no more than it knows of an empty week in a phone's panel", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      })),
    );
    try {
      fakeClient({ feed: aTodoFeedState({ status: "broken" }) });
      signedIn();
      renderTodo();
      act(() => setTodoDrawerSnap("half"));
      const panel = await screen.findByText("No tasks this week.");
      expect(panel).toBeInTheDocument();
      expect(screen.queryByText("Nothing due this week.")).toBeNull();
    } finally {
      act(() => setTodoDrawerSnap("peek"));
      vi.unstubAllGlobals();
    }
  });
});

describe("your own tasks", () => {
  // Tuesday, Sep 29, 2pm in New York.
  const office = anOwnTask({
    uid: "own-office-hours-0001",
    title: "Office hours",
    courseCode: "CMSC216",
    dueDate: "2026-09-29",
    dueAt: "2026-09-29T18:00:00.000Z",
  });

  it("has a right-click menu with what fits each item", async () => {
    const client = fakeClient({ items: [aTodoItem(), office] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const card = (title: string) => {
      const box = screen.getByRole("checkbox", { name: `Done: ${title}` });
      const li = box.closest("li");
      if (!li) throw new Error(`no card for ${title}`);
      return li;
    };
    await screen.findByRole("checkbox", { name: "Done: Project 2" });
    // An ELMS item: check it off, or open it in ELMS.
    fireEvent.contextMenu(card("Project 2"), { clientX: 20, clientY: 20 });
    let menu = await screen.findByRole("menu", { name: "Project 2" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual(["Mark done", "Open in ELMS", "Hide CMSC216"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Mark done" }));
    expect(client.done).toHaveBeenCalledWith({
      uid: "event-assignment-4410001",
      done: true,
    });
    // Your own task: check it, change it, move it, or delete it.
    fireEvent.contextMenu(card("Office hours"), { clientX: 20, clientY: 20 });
    menu = await screen.findByRole("menu", { name: "Office hours" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual([
      "Mark done",
      "Edit",
      "Move a day earlier",
      "Move a day later",
      "Hide CMSC216",
      "Delete",
    ]);
    await user.click(
      within(menu).getByRole("menuitem", { name: "Move a day later" }),
    );
    expect(client.saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ uid: office.uid, dueDate: "2026-09-30" }),
    );
    const moved = await screen.findByText("Moved Office hours to Wed, Sep 30");
    const toast = moved.closest("li");
    if (!toast) throw new Error("no toast");
    await user.click(within(toast).getByRole("button", { name: "Undo" }));
    expect(client.saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ uid: office.uid, dueDate: "2026-09-29" }),
    );
    // Edit opens the form on what it has.
    fireEvent.contextMenu(card("Office hours"), { clientX: 20, clientY: 20 });
    menu = await screen.findByRole("menu", { name: "Office hours" });
    await user.click(within(menu).getByRole("menuitem", { name: "Edit" }));
    expect(await screen.findByRole("textbox", { name: "Title" })).toHaveValue(
      "Office hours",
    );
  });

  it("lists tasks with no date in the sidebar, under the composer", async () => {
    fakeClient({ items: [aTodoItem(), anOwnTask()] });
    signedIn();
    renderTodo();
    const section = await within(
      await screen.findByRole("complementary", { name: "Sidebar" }),
    ).findByRole("region", { name: "No date" });
    expect(
      within(section).getByText("Email Dr. Kim about the lab"),
    ).toBeVisible();
  });

  it("hides the course of a task with no date, though nothing of its is due this week", async () => {
    const client = fakeClient({
      items: [
        aTodoItem({ uid: "math", courseLabel: null, courseCode: "MATH240" }),
        anOwnTask({ courseCode: "CMSC216" }),
      ],
    });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const title = "Email Dr. Kim about the lab";
    await user.click(
      await screen.findByRole("button", { name: `${title} options` }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Hide CMSC216" }),
    );
    expect(client.hideCourse).toHaveBeenCalledWith({
      key: "CMSC216",
      hidden: true,
    });
    expect(screen.queryByText(title)).toBeNull();
    expect(await screen.findByText("Hid CMSC216")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText(title)).toBeVisible();
  });

  it("keeps a task with no date in its place when it's checked, with Undo", async () => {
    const client = fakeClient({ items: [anOwnTask()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const title = "Email Dr. Kim about the lab";
    await user.click(
      await screen.findByRole("checkbox", { name: `Done: ${title}` }),
    );
    const section = screen.getByRole("region", { name: "No date" });
    expect(within(section).getByText(title)).toBeVisible();
    await user.click(
      within(section).getByRole("button", { name: `Undo: ${title}` }),
    );
    expect(client.done).toHaveBeenLastCalledWith(
      expect.objectContaining({ done: false }),
    );
  });

  it("lets a checked task with no date go when you leave the week", async () => {
    fakeClient({ items: [anOwnTask()] });
    signedIn();
    renderTodoRoute();
    const user = userEvent.setup();
    const name = "Done: Email Dr. Kim about the lab";
    await user.click(await screen.findByRole("checkbox", { name }));
    expect(screen.getByRole("checkbox", { name })).toBeChecked();
    await user.click(screen.getByRole("link", { name: "Ahead a week" }));
    await waitFor(() =>
      expect(screen.queryByRole("checkbox", { name })).toBeNull(),
    );
  });

  it("keeps the keyboard on the tasks when a menu moves or deletes one", async () => {
    const task = (uid: string, title: string, dueDate: string) =>
      anOwnTask({ uid, title, dueDate, dueAt: null });
    fakeClient({
      items: [
        task("own-focus-0001", "Email advisor", "2026-09-29"),
        task("own-focus-0002", "Buy goggles", "2026-09-29"),
        task("own-focus-0003", "Do laundry", "2026-10-04"),
      ],
    });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const more = (title: string) =>
      screen.findByRole("button", { name: `${title} options` });
    const choose = async (title: string, name: string) => {
      (await more(title)).focus();
      await user.keyboard("{Enter}");
      (await screen.findByRole("menuitem", { name })).focus();
      await user.keyboard("{Enter}");
      // The few frames it holds focus for, unless something's pressed.
      await new Promise((done) => setTimeout(done, 150));
    };
    await choose("Buy goggles", "Move a day later");
    await waitFor(async () => expect(await more("Buy goggles")).toHaveFocus());
    // Out of the week: the nearest one still in it.
    await choose("Do laundry", "Move a day later");
    await waitFor(async () => expect(await more("Buy goggles")).toHaveFocus());
    await choose("Email advisor", "Delete");
    await waitFor(async () => expect(await more("Buy goggles")).toHaveFocus());
    // The last one leaves its day's own way to add.
    await choose("Buy goggles", "Delete");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Add a task on Wed, Sep 30" }),
      ).toHaveFocus(),
    );
  });

  it("leaves the keyboard at the panel's Add a task once the last task with no date is deleted", async () => {
    fakeClient({ items: [anOwnTask()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    (
      await screen.findByRole("button", {
        name: "Email Dr. Kim about the lab options",
      })
    ).focus();
    await user.keyboard("{Enter}");
    (await screen.findByRole("menuitem", { name: "Delete" })).focus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(
        within(sidebar()).getByRole("textbox", { name: "New task" }),
      ).toHaveFocus(),
    );
  });

  it("changes a task in the form that adds one, a click on it away", async () => {
    const client = fakeClient({ items: [office] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Office hours" }),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Office hours options",
      }),
    );
    // The ⋯ holds the right-click menu's actions, less the Edit you're in.
    expect(
      within(await screen.findByRole("menu", { name: "Office hours" }))
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual([
      "Mark done",
      "Move a day earlier",
      "Move a day later",
      "Hide CMSC216",
      "Delete",
    ]);
    await user.keyboard("{Escape}");
    const title = await screen.findByRole("textbox", { name: "Title" });
    expect(title).toHaveAccessibleDescription(
      "Due: Tue, Sep 29, 2pm. CMSC216.",
    );
    await user.clear(title);
    await user.type(title, "Office hours, bring Project 2");
    await user.click(
      screen.getByRole("button", { name: "Due: Tue, Sep 29, 2pm" }),
    );
    await user.click(await screen.findByRole("button", { name: "No date" }));
    await user.click(await screen.findByRole("button", { name: "Save task" }));
    expect(client.saveTask).toHaveBeenCalledWith({
      uid: office.uid,
      title: "Office hours, bring Project 2",
      courseCode: "CMSC216",
      dueDate: null,
      dueTime: null,
    });
    expect(
      await screen.findByRole("region", { name: "No date" }),
    ).toBeVisible();
  });

  it("saves only what was picked: a task moved meanwhile stays where it went", async () => {
    const client = fakeClient({ items: [office] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Office hours" }),
    );
    const form = await screen.findByRole("dialog", { name: "Office hours" });
    await user.click(within(form).getByRole("combobox", { name: "Course" }));
    await user.click(await screen.findByRole("option", { name: "No course" }));
    await user.click(
      within(form).getByRole("button", { name: "Office hours options" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Move a day later" }),
    );
    // The form goes with the card to its new day; reopened, it says that day.
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull(),
    );
    await user.click(
      await screen.findByRole("button", { name: "Office hours" }),
    );
    expect(
      await screen.findByRole("button", { name: "Due: Wed, Sep 30, 2pm" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save task" }));
    expect(client.saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ courseCode: null, dueDate: "2026-09-30" }),
    );
  });

  it("keeps a new title and day from elsewhere where the form changed neither", async () => {
    const undated = { ...office, dueDate: null, dueAt: null };
    const client = fakeClient({ items: [undated] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Office hours" }),
    );
    const form = await screen.findByRole("dialog", { name: "Office hours" });
    await user.click(within(form).getByRole("combobox", { name: "Course" }));
    await user.click(await screen.findByRole("option", { name: "No course" }));
    // A time finds a day of its own: today, since it's Monday noon.
    await user.click(
      within(form).getByRole("button", { name: "Due: No date" }),
    );
    fireEvent.change(await screen.findByLabelText("Time"), {
      target: { value: "17:30" },
    });
    // Renamed and given a day on another device.
    client.answer({
      feed: aTodoFeedState(),
      items: [
        {
          ...undated,
          title: "Office hours with Dr. Kim",
          dueDate: "2026-10-02",
        },
      ],
    });
    await act(() => queries.invalidateQueries());
    const renamed = "Office hours with Dr. Kim";
    await user.click(await screen.findByRole("button", { name: renamed }));
    expect(await screen.findByRole("textbox", { name: "Title" })).toHaveValue(
      renamed,
    );
    await user.click(screen.getByRole("button", { name: "Save task" }));
    expect(client.saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: renamed,
        courseCode: null,
        dueDate: "2026-10-02",
        dueTime: 1050,
      }),
    );
  });

  it("keeps changes a press outside left unsaved, for that task alone, until Escape", async () => {
    const client = fakeClient({ items: [office, anOwnTask()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const open = async (name: string) => {
      await user.click(await screen.findByRole("button", { name }));
      return screen.findByRole("textbox", { name: "Title" });
    };
    const closed = () =>
      waitFor(() =>
        expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull(),
      );
    await user.type(await open("Office hours"), ", bring Project 2");
    await user.click(
      screen.getByRole("button", { name: "Due: Tue, Sep 29, 2pm" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Friday, Oct 2" }),
    );
    await user.click(screen.getByText("Your tasks"));
    await closed();
    expect(client.saveTask).not.toHaveBeenCalled();
    // Another task's form has its own words.
    expect(await open("Email Dr. Kim about the lab")).toHaveValue(
      "Email Dr. Kim about the lab",
    );
    await user.keyboard("{Escape}");
    await closed();
    const title = await open("Office hours");
    expect(title).toHaveValue("Office hours, bring Project 2");
    expect(
      screen.getByRole("button", { name: "Due: Fri, Oct 2, 2pm" }),
    ).toBeVisible();
    await user.click(title);
    await user.keyboard("{Escape}");
    await closed();
    expect(await open("Office hours")).toHaveValue("Office hours");
  });

  it("deletes a task at once, and Undo puts it back as it was, done and all", async () => {
    const client = fakeClient({ items: [office], done: [office.uid] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Office hours" }),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Office hours options",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(screen.queryByText("Office hours")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(client.deleteTask).toHaveBeenCalledWith({ uid: office.uid });
    expect(await screen.findByText("Deleted Office hours")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(client.done).toHaveBeenCalledWith({
        uid: office.uid,
        done: true,
      }),
    );
    expect(client.saveTask).toHaveBeenCalledWith({
      uid: office.uid,
      title: "Office hours",
      courseCode: "CMSC216",
      dueDate: "2026-09-29",
      dueTime: 14 * 60,
    });
    expect(await screen.findByText("Office hours")).toBeVisible();
  });
});

describe("two tasks deleted one after the other", () => {
  it("both come back with one Undo, though another was moved between", async () => {
    const task = (uid: string, title: string) =>
      anOwnTask({ uid, title, dueDate: "2026-09-29", dueAt: null });
    const client = fakeClient({
      items: [
        task("own-two-0001", "Email advisor"),
        task("own-two-0002", "Buy goggles"),
        task("own-two-0003", "Do laundry"),
      ],
    });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const choose = async (title: string, name: string) => {
      await user.click(
        await screen.findByRole("button", { name: `${title} options` }),
      );
      await user.click(await screen.findByRole("menuitem", { name }));
    };
    await choose("Email advisor", "Delete");
    await choose("Do laundry", "Move a day later");
    await choose("Buy goggles", "Delete");
    const toast = (await screen.findByText("Deleted 2 tasks")).closest("li");
    if (!toast) throw new Error("no toast");
    expect(client.deleteTask).toHaveBeenCalledTimes(2);
    await user.click(within(toast).getByRole("button", { name: "Undo" }));
    expect(
      await screen.findByRole("checkbox", { name: "Done: Email advisor" }),
    ).toBeVisible();
    expect(
      await screen.findByRole("checkbox", { name: "Done: Buy goggles" }),
    ).toBeVisible();
  });
});

describe("tasks that don't delete", () => {
  it("are tried again together, each once", async () => {
    const task = (uid: string, title: string) =>
      anOwnTask({ uid, title, dueDate: "2026-09-29", dueAt: null });
    const client = fakeClient({
      items: [
        task("own-fail-001", "Email advisor"),
        task("own-fail-002", "Buy goggles"),
      ],
    });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const remove = async (title: string) => {
      await user.click(
        await screen.findByRole("button", { name: `${title} options` }),
      );
      await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    };
    const fail = async () => {
      throw new Error("offline");
    };
    client.deleteTask
      .mockImplementationOnce(fail)
      .mockImplementationOnce(fail)
      .mockImplementationOnce(fail);
    await remove("Email advisor");
    expect(await screen.findByText("That didn't delete")).toBeVisible();
    // Again from its own menu: still one task that didn't delete.
    await remove("Email advisor");
    await waitFor(() => expect(client.deleteTask).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("That didn't delete")).toBeVisible();
    await remove("Buy goggles");
    await waitFor(() =>
      expect(screen.getByText("2 tasks didn't delete")).toBeVisible(),
    );
    client.deleteTask.mockClear();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(client.deleteTask.mock.calls.map(([input]) => input.uid)).toEqual([
        "own-fail-001",
        "own-fail-002",
      ]),
    );
    expect(await screen.findByText("Deleted 2 tasks")).toBeVisible();
  });
});

describe("⌘Z", () => {
  const midterm = aTodoItem({
    uid: "event-calendar-event-3",
    title: "Midterm 1",
  });
  const office = anOwnTask({
    uid: "own-office01",
    title: "Office hours",
    courseCode: "CMSC216",
    dueDate: "2026-09-29",
    dueAt: "2026-09-29T18:00:00.000Z",
  });
  const undoKey = (user: ReturnType<typeof userEvent.setup>) =>
    user.keyboard("{Control>}z{/Control}");
  const box = (title: string) =>
    screen.findByRole("checkbox", { name: `Done: ${title}` });
  const toastGone = (words: string) =>
    waitFor(() => expect(screen.queryByText(words)).toBeNull());

  async function open(options: Parameters<typeof fakeClient>[0]) {
    const client = fakeClient(options);
    signedIn();
    renderTodo();
    return { client, user: userEvent.setup() };
  }

  it("takes back a check on the week as its toast's Undo does, once", async () => {
    const { client, user } = await open({ items: [midterm] });
    await user.click(await box("Midterm 1"));
    expect(await screen.findByText("Marked Midterm 1 done")).toBeVisible();
    await undoKey(user);
    expect(await box("Midterm 1")).not.toBeChecked();
    expect(client.done).toHaveBeenLastCalledWith({
      uid: midterm.uid,
      done: false,
    });
    await toastGone("Marked Midterm 1 done");
    // Nothing's left to take back.
    await undoKey(user);
    expect(client.done).toHaveBeenCalledTimes(2);
  });

  it("takes back an uncheck, and does nothing the toast's Undo already did", async () => {
    const { client, user } = await open({
      items: [midterm],
      done: [midterm.uid],
    });
    await user.click(await box("Midterm 1"));
    await undoKey(user);
    expect(await box("Midterm 1")).toBeChecked();
    await user.click(await box("Midterm 1"));
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await box("Midterm 1")).toBeChecked();
    const asked = client.done.mock.calls.length;
    await undoKey(user);
    expect(client.done).toHaveBeenCalledTimes(asked);
  });

  it("puts back a deleted task and a hidden course, the latest first", async () => {
    const { client, user } = await open({ items: [midterm, office] });
    await user.click(
      await screen.findByRole("button", { name: "Office hours" }),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Office hours options",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(await screen.findByText("Deleted Office hours")).toBeVisible();
    fireEvent.contextMenu(screen.getByText("Midterm 1"));
    await user.click(
      await screen.findByRole("menuitem", { name: "Hide CMSC216" }),
    );
    expect(screen.queryByText("Midterm 1")).toBeNull();
    await undoKey(user);
    expect(await screen.findByText("Midterm 1")).toBeVisible();
    expect(client.saveTask).not.toHaveBeenCalled();
    await undoKey(user);
    expect(await screen.findByText("Office hours")).toBeVisible();
    expect(client.saveTask).toHaveBeenCalledOnce();
  });

  describe("after moving a task", () => {
    /** Runs one of Office hours' menu items. */
    async function choose(
      user: ReturnType<typeof userEvent.setup>,
      title: string,
      name: string,
    ) {
      const card = (await box(title)).closest("li");
      if (!card) throw new Error(`no card for ${title}`);
      fireEvent.contextMenu(card, { clientX: 20, clientY: 20 });
      await user.click(await screen.findByRole("menuitem", { name }));
    }

    it("takes back the day alone: what you changed since stays", async () => {
      const { client, user } = await open({ items: [office] });
      await choose(user, "Office hours", "Move a day later");
      await choose(user, "Office hours", "Edit");
      const title = await screen.findByRole("textbox", { name: "Title" });
      await user.clear(title);
      await user.type(title, "Ask about lab 3{Enter}");
      await box("Ask about lab 3");
      expect(client.saveTask).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: "Ask about lab 3",
          dueDate: "2026-09-30",
        }),
      );
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      await undoKey(user);
      expect(client.saveTask).toHaveBeenLastCalledWith({
        uid: office.uid,
        title: "Ask about lab 3",
        courseCode: "CMSC216",
        dueDate: "2026-09-29",
        dueTime: 14 * 60,
      });
      expect(await box("Ask about lab 3")).toBeVisible();
    });
  });
});

describe("the connect page", () => {
  it("disconnects at once with Undo, and no dialog", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    wrap(<ConnectPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(screen.getByLabelText(/ELMS calendar link/)).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("ELMS disconnected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText(/ELMS is connected/)).toBeVisible();
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it("sends a waiting disconnect when the page goes away", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    wrap(<ConnectPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    window.dispatchEvent(new Event("pagehide"));
    await waitFor(() => expect(client.disconnect).toHaveBeenCalledTimes(1));
  });

  it("can't disconnect while a new link is being checked", async () => {
    const client = fakeClient({ feed: aTodoFeedState({ status: "broken" }) });
    let answer: () => void = () => {};
    client.connect.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () =>
          resolve({ status: "connected", feed: aTodoFeedState(), items: [] });
      }),
    );
    signedIn();
    wrap(<ConnectPage />);
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText(/new ELMS calendar link/),
      testFeedLink(TEST_FEED_TOKENS.calendar),
    );
    await user.click(
      screen.getByRole("button", { name: "Connect the new link" }),
    );
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeDisabled();
    client.answer({ feed: aTodoFeedState() });
    answer();
    await screen.findByText(/ELMS is connected\. /);
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  });

  it("takes Undo down once a new link is connected, from any page", async () => {
    const client = fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    await screen.findByText("Project 2");
    act(() => disconnectElms(queries));
    expect(await screen.findByText("ELMS disconnected")).toBeVisible();
    const popover = await openElms(user);
    await user.type(
      within(popover).getByLabelText(/ELMS calendar link/),
      testFeedLink(TEST_FEED_TOKENS.calendar),
    );
    await user.click(
      within(popover).getByRole("button", { name: "Connect ELMS" }),
    );
    await waitFor(() => expect(client.connect).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(screen.queryByText("ELMS disconnected")).toBeNull(),
    );
    expect(client.disconnect).toHaveBeenCalledOnce();
  });

  it("is named ELMS link once connected, and Connect ELMS before", async () => {
    fakeClient({ items: [aTodoItem()] });
    signedIn();
    wrap(<ConnectPage />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "ELMS link" }),
    ).toBeVisible();
    // "‹ Todo" is the way back; no second one competes with Disconnect.
    expect(
      within(screen.getByRole("main")).getByRole("link", { name: "Todo" }),
    ).toHaveAttribute("href", "/todo");
    expect(
      screen.queryByRole("link", { name: "Back to your week" }),
    ).toBeNull();
  });

  it("offers the way back to the week just after connecting here", async () => {
    fakeClient({ feed: null });
    signedIn();
    wrap(<ConnectPage />);
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText(/ELMS calendar link/),
      testFeedLink(TEST_FEED_TOKENS.calendar),
    );
    // Said in a region that was on the page before, so a screen reader
    // hears it (the form's own goes with the form).
    const regions = screen.getAllByRole("status");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText(/^Connected\./)).toBeVisible();
    expect(
      regions.some(
        (r) => r.isConnected && r.textContent === "ELMS is connected.",
      ),
    ).toBe(true);
    expect(
      screen.getByRole("link", { name: "Back to your week" }),
    ).toHaveAttribute("href", "/todo");
  });

  it("says under the field what's wrong with a link, and asks ELMS nothing", async () => {
    const client = fakeClient({ feed: null });
    signedIn();
    wrap(<ConnectPage />);
    const user = userEvent.setup();
    const field = await screen.findByLabelText(/ELMS calendar link/);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription("Paste your link first.");
    await user.type(field, "https://example.com/feed.ics");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(field).toHaveAccessibleDescription(/^That link isn't from ELMS\./);
    // Pasted without its https://: still our words, not the browser's bubble.
    await user.clear(field);
    await user.type(field, "umd.instructure.com/calendar");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(field).toHaveAccessibleDescription(/^That's a page in ELMS/);
    expect(client.connect).not.toHaveBeenCalled();
  });

  it("is named Connect ELMS while there's no link", async () => {
    fakeClient({ feed: null });
    signedIn();
    wrap(<ConnectPage />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Connect ELMS" }),
    ).toBeVisible();
  });

  it("reads a dropped file here and sends only its items", async () => {
    const client = fakeClient();
    signedIn();
    wrap(<ConnectPage />);
    const user = userEvent.setup();
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:file-1",
      "DTSTART:20261002T035900Z",
      "SUMMARY:Homework 4 [MATH240-0201: Linear Algebra]",
      "DESCRIPTION:Submit on the course site (secret notes)",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const file = new File([ics], "deadlines.ics", { type: "text/calendar" });
    await user.upload(
      await screen.findByTitle("Choose a calendar file (.ics)"),
      file,
    );
    await waitFor(() => expect(client.importFile).toHaveBeenCalledTimes(1));
    const sent = JSON.stringify(client.importFile.mock.calls[0]);
    expect(sent).toContain("Homework 4");
    expect(sent).not.toContain("secret notes");
    expect(sent).not.toContain("BEGIN:VCALENDAR");
    expect(await screen.findByText(importWords(2, 1))).toBeVisible();
  });

  it("says when a file isn't a calendar", async () => {
    const client = fakeClient();
    signedIn();
    wrap(<ConnectPage />);
    const user = userEvent.setup();
    await user.upload(
      await screen.findByTitle("Choose a calendar file (.ics)"),
      new File(["hello"], "notes.ics"),
    );
    expect(
      await screen.findByText("That file isn't a calendar. Pick an .ics file."),
    ).toBeVisible();
    expect(client.importFile).not.toHaveBeenCalled();
  });
});

describe("importWords", () => {
  it("counts in plain words", () => {
    expect(importWords(1, 0)).toBe("Added 1 deadline from the file.");
    expect(importWords(0, 0)).toBe("Nothing new to add from that file.");
    expect(importWords(12, 1)).toBe(
      "Added 12 deadlines from the file. 1 deadline was already on your ELMS feed or too far from today, so we left it out.",
    );
    // An event with no date we could read is neither of those.
    expect(importWords(12, 0, 2)).toBe(
      "Added 12 deadlines from the file. We couldn't read 2 events in it.",
    );
  });
});

describe("on a phone", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.style.fontSize = "";
  });

  // Tuesday, Sep 29, 2pm in New York.
  const office = anOwnTask({
    uid: "own-office-hours-0002",
    title: "Office hours",
    courseCode: "CMSC216",
    dueDate: "2026-09-29",
    dueAt: "2026-09-29T18:00:00.000Z",
  });

  it("is a list of days, with the panel in a drawer, and a + that adds in a sheet", async () => {
    fakeClient({ items: [aTodoItem(), office, anOwnTask()] });
    signedIn();
    renderTodo();
    await screen.findByRole("checkbox", { name: "Done: Project 2" });
    expect(screen.queryByRole("complementary", { name: "Sidebar" })).toBeNull();
    // What has no date is in the list too, not only in the drawer.
    const main = screen.getByRole("main");
    expect(
      within(main).getByRole("region", { name: "No date" }),
    ).toBeInTheDocument();
    const drawer = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-workbench-drawer]");
      if (!el) throw new Error("no drawer yet");
      return el;
    });
    expect(
      within(drawer).getByRole("button", {
        name: "Your tasks, 0 of 2 done. Raise the panel",
      }),
    ).toBeVisible();
    const user = userEvent.setup();
    // At rest its own row has the +; raised, the panel's header has one too.
    const [add] = within(drawer).getAllByRole("button", { name: "Add a task" });
    if (!add) throw new Error("no + on the drawer");
    await user.click(add);
    let sheet = await screen.findByRole("dialog", { name: "Add a task" });
    await waitFor(() =>
      expect(
        within(sheet).getByRole("textbox", { name: "New task" }),
      ).toHaveFocus(),
    );
    // The panel stays down: only the form is asked for.
    expect(drawer).toHaveAttribute("data-snap", "peek");
    // Added, the sheet steps out of the way.
    await user.keyboard("Buy a lab coat{Enter}");
    expect(await within(main).findByText("Buy a lab coat")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Add a task" })).toBeNull(),
    );
    // A day is named by its heading; its + starts a task there.
    expect(
      within(main).getByRole("region", {
        name: "Tomorrow, Tue, Sep 29: 2 due",
      }),
    ).toBeInTheDocument();
    await user.click(
      within(main).getByRole("button", { name: "Add a task on Tue, Sep 29" }),
    );
    sheet = await screen.findByRole("dialog", { name: "Add a task" });
    expect(
      within(sheet).getByRole("button", { name: "Due: Tue, Sep 29" }),
    ).toBeVisible();
    // A tap above the sheet closes it; the drawer's + brings the words back.
    await user.type(within(sheet).getByRole("textbox"), "Lab writeup");
    act(() => stopTask());
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Add a task" })).toBeNull(),
    );
    await user.click(add);
    sheet = await screen.findByRole("dialog", { name: "Add a task" });
    expect(within(sheet).getByRole("textbox")).toHaveValue("Lab writeup");
    expect(
      within(sheet).getByRole("button", { name: "Due: Tue, Sep 29" }),
    ).toBeVisible();
  });

  it("sends the week's confetti once, with the drawer down and then up", async () => {
    fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const box = await screen.findByRole("checkbox", {
      name: "Done: Project 2",
    });
    await waitFor(() =>
      expect(document.querySelector("[data-drawer-peek]")).not.toBeNull(),
    );
    await user.click(box);
    await waitFor(() => expect(burstConfetti).toHaveBeenCalledTimes(1), {
      timeout: 3_000,
    });
    await user.click(screen.getByRole("button", { name: "Undo: Project 2" }));
    act(() => setTodoDrawerSnap("half"));
    await user.click(box);
    await new Promise((r) => setTimeout(r, 600));
    expect(burstConfetti).toHaveBeenCalledTimes(1);
  });

  it("opens an item's details in a sheet, with what its menus hold", async () => {
    const client = fakeClient({ items: [aTodoItem(), office] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    // An ELMS item: check it off, or open it in ELMS. The kit's menu sheet,
    // with when and whose under its title.
    await user.click(await screen.findByRole("button", { name: "Project 2" }));
    let sheet = await screen.findByRole("dialog", { name: "Project 2" });
    expect(within(sheet).getByText("From ELMS")).toBeVisible();
    expect(
      within(sheet).getByRole("menuitem", { name: "Open in ELMS" }),
    ).toHaveAttribute("target", "_blank");
    await user.click(
      within(sheet).getByRole("menuitem", { name: "Mark done" }),
    );
    expect(client.done).toHaveBeenCalledWith({
      uid: "event-assignment-4410001",
      done: true,
    });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Project 2" })).toBeNull(),
    );
    // The sheet has every action, so the card shows no ⋯.
    expect(
      screen.queryByRole("button", { name: "Project 2 options" }),
    ).toBeNull();
    // Your own task: change it, move it a day, hide its course, or delete it.
    await user.click(screen.getByRole("button", { name: "Office hours" }));
    sheet = await screen.findByRole("dialog", { name: "Office hours" });
    const rows = within(sheet).getAllByRole("menuitem");
    expect(rows.map((b) => b.textContent)).toEqual([
      "Mark done",
      "Edit",
      "Move a day earlier",
      "Move a day later",
      "Hide CMSC216",
      "Delete",
    ]);
    // Each with its icon, and only Delete in red.
    for (const row of rows) expect(row.querySelector("svg")).not.toBeNull();
    expect(rows.map((r) => r.getAttribute("data-variant"))).toEqual([
      ...rows.slice(1).map(() => "default"),
      "destructive",
    ]);
    await user.click(
      within(sheet).getByRole("menuitem", { name: "Move a day later" }),
    );
    expect(client.saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ uid: office.uid, dueDate: "2026-09-30" }),
    );
    // The drawer is at rest, so its own row says it.
    expect(
      await screen.findByRole("button", {
        name: "Moved Office hours to Wed, Sep 30. Raise the panel",
      }),
    ).toBeVisible();
    // Edit: its fields, in a sheet in its place.
    await user.click(screen.getByRole("button", { name: "Office hours" }));
    sheet = await screen.findByRole("dialog", { name: "Office hours" });
    await user.click(within(sheet).getByRole("menuitem", { name: "Edit" }));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    sheet = await screen.findByRole("dialog", { name: "Edit task" });
    expect(within(sheet).getByRole("textbox", { name: "Title" })).toHaveValue(
      "Office hours",
    );
  });

  // Safari doesn't focus a button on a tap, so the sheets can't go by what
  // had focus as they opened.
  it("gives focus back to the item's button from its sheets, focused or not", async () => {
    fakeClient({ items: [aTodoItem(), office] });
    signedIn();
    renderTodo();
    const user = userEvent.setup();
    const row = await screen.findByRole("button", { name: "Office hours" });
    fireEvent.click(row);
    expect(row).not.toHaveFocus();
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(row).toHaveFocus());
    // Edit's own sheet goes back to the same place.
    row.blur();
    fireEvent.click(row);
    const sheet = await screen.findByRole("dialog", { name: "Office hours" });
    fireEvent.click(within(sheet).getByRole("menuitem", { name: "Edit" }));
    const title = await screen.findByRole("textbox", { name: "Title" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await user.click(title);
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull(),
    );
    await waitFor(() => expect(row).toHaveFocus());
  });

  it("at large text, leads the page with Back, Today and Ahead, and keeps the week's dates in the bar", async () => {
    document.documentElement.style.fontSize = "32px";
    vi.stubGlobal("innerWidth", 390);
    fakeClient({ items: [aTodoItem()] });
    signedIn();
    renderTodo();
    const bar = await screen.findByRole("banner");
    expect(
      await within(bar).findByRole("heading", { level: 1 }),
    ).toHaveTextContent(/ – /);
    await waitFor(() =>
      expect(
        within(bar).queryByRole("navigation", { name: "Weeks" }),
      ).toBeNull(),
    );
    const weeks = within(screen.getByRole("main")).getByRole("navigation", {
      name: "Weeks",
    });
    expect(
      within(weeks).getByRole("link", { name: "Ahead a week" }),
    ).toBeVisible();
  });
});
