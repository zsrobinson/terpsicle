import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REASON_WORDS } from "~/core/moderation/policy-text";
import type {
  AdminReason,
  MeUser,
  QueueItem,
  ResolveResult,
} from "~/core/schema";
import type {
  AdminHealth,
  DecisionEntry,
  DecisionListResult,
} from "~/core/schema/admin";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { AppFrame } from "~/features/site/app-frame";
import { adminApi } from "~/server/fns/admin-api";
import { ApiCallError } from "~/server/fns/api";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { AdminFrame } from "./admin-frame";
import { AdminGate } from "./admin-gate";
import { type DecisionsClient, DecisionsPage } from "./decisions-page";
import { type AdminClient, QueuePage, type QueueView } from "./queue-page";

const NOW = new Date("2027-01-10T12:00:00.000Z");
const minutesAgo = (m: number) =>
  new Date(NOW.getTime() - m * 60_000).toISOString();

const ADMIN: MeUser = {
  id: "tadmin",
  name: "Test Admin",
  email: "tadmin@terpmail.umd.edu",
  isAdmin: true,
  createdAt: "2026-10-01T15:00:00.000Z",
};

const wrap = (node: ReactNode) =>
  render(
    <TooltipProvider delayDuration={0}>
      {node}
      <Toaster />
    </TooltipProvider>,
  );

function signedInAs(user: MeUser | null, testMode = false) {
  useAccount.setState({
    status: user ? "signed-in" : "signed-out",
    flags: { ...FLAGS_OFF, signIn: true, authTestMode: testMode },
    user,
    deleteAfter: null,
  });
}

const anItem = (over: Partial<QueueItem> = {}): QueueItem => ({
  id: "AAAAAAAAAAAAAAAAAAAAAA",
  kind: "review",
  targetId: "review-1",
  course: "CMSC351",
  text: "Great class. Email the TA at ta@example.com if your grade is wrong.",
  textHash: "a".repeat(64),
  reasons: [
    { code: "email", source: "rules", action: "hold", span: [29, 43] },
    { code: "personal-info", source: "policy", action: "hold", score: 0.74 },
  ],
  scores: { "personal-info": 0.74, spam: 0.01 },
  urgent: false,
  status: "open",
  createdAt: minutesAgo(180),
  closedAt: null,
  resolution: null,
  stoppedUntil: null,
  review: null,
  ...over,
});

const HEALTH: AdminHealth = {
  aiCalls: { today: 132, cap: 2000 },
  retry: { waiting: 1, oldestAt: minutesAgo(4) },
  queue: { open: 2, urgent: 1, oldestAt: minutesAgo(180) },
};

function fakeClient(items: QueueItem[], over: Partial<AdminClient> = {}) {
  const closed = items.map((i) => ({
    ...i,
    status: "closed" as const,
    closedAt: NOW.toISOString(),
  }));
  return {
    health: vi.fn(async () => HEALTH),
    queue: vi.fn(async (input: { status?: "open" | "closed" }) => ({
      items: input.status === "closed" ? closed : items,
      open: items.length,
    })),
    resolve: vi.fn(
      async (input: { id: string }): Promise<ResolveResult> => ({
        status: "ok",
        item: { ...closed[0], id: input.id } as QueueItem,
      }),
    ),
    undo: vi.fn(
      async (): Promise<ResolveResult> => ({
        status: "ok",
        item: items[0] as QueueItem,
      }),
    ),
    samples: vi.fn(async () => ({ items })),
    chatRemove: vi.fn(
      async (input: { reason: AdminReason }): Promise<ResolveResult> => ({
        status: "ok",
        item: {
          ...anItem({ kind: "chat", targetId: "202701:CMSC351:msg-0000001" }),
          status: "closed",
          closedAt: NOW.toISOString(),
          resolution: { decision: "remove", reason: input.reason },
        },
      }),
    ),
    ...over,
  } satisfies AdminClient;
}

beforeEach(() => signedInAs(ADMIN));

/** A component as the one route of a memory router at `path`. */
function renderInRouter(node: ReactNode, path: string) {
  const root = createRootRoute({
    component: () => (
      <AppFrame>
        <Outlet />
      </AppFrame>
    ),
  });
  // Its own route, since the bar says where you are from it.
  const page = createRoute({
    getParentRoute: () => root,
    path: new URL(path, "https://terpsicle.test").pathname,
    component: () => node,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return { ...wrap(<RouterProvider router={router} />), router };
}

/**
 * The queue page at `/admin`, its view from the URL as the route reads it,
 * so the view switch's links really switch it.
 */
function renderQueue(client: AdminClient, view: QueueView = "waiting") {
  function Queue() {
    const show = useRouterState({
      select: (s) => (s.location.search as { show?: string }).show,
    });
    return (
      <QueuePage
        view={show === "decided" ? "decided" : "waiting"}
        client={client}
        now={() => NOW}
      />
    );
  }
  return renderInRouter(
    <Queue />,
    view === "decided" ? "/admin?show=decided" : "/admin",
  );
}

/** A page section, by its heading. */
async function findSection(name: string): Promise<HTMLElement> {
  const heading = await screen.findByRole("heading", { level: 2, name });
  const section = heading.closest("section");
  if (!section) throw new Error(`no section around ${name}`);
  return section;
}

describe("the admin gate", () => {
  it("puts the panel under the family bar, which names it", async () => {
    renderInRouter(<AdminFrame>the panel</AdminFrame>, "/admin");
    const bar = await screen.findByRole("banner");
    expect(within(bar).getByText("Admin")).toBeInTheDocument();
    // Admin is no product: no product tab is the current page.
    expect(within(bar).queryByRole("link", { current: "page" })).toBeNull();
    expect(screen.getByRole("main")).toHaveTextContent("the panel");
  });

  it("shows the panel only to an admin", () => {
    wrap(<AdminGate>the panel</AdminGate>);
    expect(screen.getByText("the panel")).toBeInTheDocument();
  });

  it("is the plain not-found page for anyone else signed in", async () => {
    signedInAs({ ...ADMIN, id: "tstudent", isAdmin: false });
    // The not-found page links home, so it needs a router around it.
    const router = createRouter({
      routeTree: createRootRoute({
        component: () => <AdminGate>the panel</AdminGate>,
      }),
      history: createMemoryHistory({ initialEntries: ["/admin"] }),
    });
    wrap(<RouterProvider router={router} />);
    expect(
      await screen.findByRole("heading", { name: "Nothing's at this address" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Page not found · Terpsicle");
    expect(screen.queryByText("the panel")).toBeNull();
  });

  it("sends a signed-out visitor to sign in, and back here afterwards", async () => {
    signedInAs(null);
    window.history.replaceState(null, "", "/admin/decisions?stage=human");
    const redirect = vi.fn();
    // While it leaves, the family bar and a skeleton: the bar needs a router.
    renderInRouter(
      <AdminGate redirect={redirect}>the panel</AdminGate>,
      "/admin/decisions?stage=human",
    );
    await waitFor(() =>
      expect(redirect).toHaveBeenCalledWith(
        "/signin?return=%2Fadmin%2Fdecisions%3Fstage%3Dhuman",
      ),
    );
    expect(screen.queryByText("the panel")).toBeNull();
  });
});

describe("the queue", () => {
  it("shows the health numbers, each held post, and why it was held", async () => {
    const client = fakeClient([
      anItem({
        id: "BBBBBBBBBBBBBBBBBBBBBB",
        kind: "chat",
        course: "CMSC131",
        text: "flip a table",
        reasons: [
          { code: "violence", source: "guard", action: "hold", category: "S1" },
        ],
        scores: {},
        urgent: true,
      }),
      anItem(),
    ]);
    renderQueue(client);
    const health = await findSection("Health");
    expect(await within(health).findByText("132 of 2,000")).toBeVisible();
    expect(within(health).getByText("7% used")).toBeVisible();
    expect(within(health).getByText("Oldest 4 minutes")).toBeVisible();
    expect(within(health).getByText("1 urgent, oldest 3 hours")).toBeVisible();

    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(2);
    const [urgent, review] = cards as [HTMLElement, HTMLElement];
    expect(within(urgent).getByText("Urgent")).toBeVisible();
    expect(within(urgent).getByText("Chat message in CMSC131")).toBeVisible();
    expect(within(urgent).getByText("Violence or a threat")).toBeVisible();
    expect(within(urgent).getByRole("button", { name: /Allow/ })).toBeVisible();

    expect(within(review).getByText("Review in CMSC351")).toBeVisible();
    expect(within(review).getByText("waiting 3 hours")).toBeVisible();
    // The words the rule matched are marked.
    expect(review.querySelector("mark")?.textContent).toBe("ta@example.com");
    expect(within(review).getByText("An email address")).toBeVisible();
    expect(within(review).getByText(/policy check, 74%/)).toBeVisible();
    expect(
      within(review).getByText("Policy check: personal info 74%"),
    ).toBeVisible();
    expect(
      within(review).getByRole("button", { name: /Publish/ }),
    ).toBeVisible();
  });

  it("says what readers reported, and a burst, in the shared words", async () => {
    const client = fakeClient([
      anItem({
        text: "Fine class.",
        reasons: [
          { code: "burst", source: "system", action: "hold" },
          {
            code: "reported",
            source: "reports",
            action: "hold",
            report: "names-a-student",
          },
          {
            code: "reported",
            source: "reports",
            action: "flag",
            report: "off-topic",
          },
        ],
        scores: {},
      }),
    ]);
    const user = userEvent.setup();
    renderQueue(client);
    const card = await screen.findByRole("article");
    expect(
      within(card).getByText(REASON_WORDS.burst, { exact: false }),
    ).toBeVisible();
    const reported = within(card).getAllByText(/^Reported by readers: /);
    expect(reported.map((r) => r.textContent)).toEqual([
      "Reported by readers: names a student",
      "Reported by readers: not about the course · noted only",
    ]);
    // The report's reason picks the removal reason offered first.
    await user.click(within(card).getByRole("button", { name: /Remove/ }));
    const reasons = within(card).getByRole("group", { name: "Remove because" });
    expect(within(reasons).getAllByRole("button")[0]).toHaveTextContent(
      "Targets a person",
    );
  });

  it("labels the spam guard's holds plainly, urgent first, and offers Spam", async () => {
    const client = fakeClient([
      anItem({
        kind: "chat",
        course: "CMSC131",
        text: "Free exam answers in my discord",
        urgent: true,
        reasons: [
          {
            code: "spam",
            source: "cross-room",
            action: "hold",
            crossRoom: "repeat",
          },
        ],
        scores: {},
      }),
    ]);
    const user = userEvent.setup();
    renderQueue(client);
    const card = await screen.findByRole("article");
    expect(within(card).getByText("Urgent")).toBeVisible();
    expect(
      within(card).getByText(
        /^Spam or an ad: the same message in 3 or more courses within an hour/,
      ),
    ).toHaveTextContent("· spam guard");
    await user.click(within(card).getByRole("button", { name: /Remove/ }));
    const reasons = within(card).getByRole("group", { name: "Remove because" });
    expect(within(reasons).getAllByRole("button")[0]).toHaveTextContent(
      "Spam or an ad",
    );
  });

  it("publishes at once, then Undo in the toast puts it back", async () => {
    const client = fakeClient([anItem()]);
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(await screen.findByRole("button", { name: /Publish/ }));
    expect(client.resolve).toHaveBeenCalledWith({
      id: "AAAAAAAAAAAAAAAAAAAAAA",
      textHash: "a".repeat(64),
      action: "approve",
      reason: "fine",
    });
    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    expect(await screen.findByText("Published")).toBeVisible();
    // No dialog asked first.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: /Undo/ }));
    expect(client.undo).toHaveBeenCalledWith({ id: "AAAAAAAAAAAAAAAAAAAAAA" });
    expect(await screen.findByText("Back in the queue")).toBeVisible();
    expect(await screen.findByRole("article")).toBeVisible();
  });

  it("removes with a reason, offering the one that fits first", async () => {
    const client = fakeClient([anItem()]);
    const user = userEvent.setup();
    renderQueue(client);
    const remove = await screen.findByRole("button", { name: /Remove/ });
    expect(remove).toHaveAttribute("aria-expanded", "false");
    await user.click(remove);
    expect(remove).toHaveAttribute("aria-expanded", "true");
    const reasons = () => screen.getByRole("group", { name: "Remove because" });
    expect(within(reasons()).getAllByRole("button")[0]).toHaveTextContent(
      "Personal info",
    );

    // Escape closes the list and gives focus back to Remove.
    await user.tab();
    expect(reasons()).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Remove because" })).toBeNull();
    expect(remove).toHaveFocus();
    expect(client.resolve).not.toHaveBeenCalled();

    await user.click(remove);
    await user.click(
      within(reasons()).getByRole("button", { name: "Spam or an ad" }),
    );
    expect(client.resolve).toHaveBeenCalledWith({
      id: "AAAAAAAAAAAAAAAAAAAAAA",
      textHash: "a".repeat(64),
      action: "remove",
      reason: "spam",
    });
    expect(await screen.findByText("Removed: Spam or an ad")).toBeVisible();
  });

  it("shows a held review's instructor, rating, term and grade", async () => {
    const client = fakeClient([
      anItem({
        review: {
          instructor: "Ada Brandt",
          rating: 2,
          termId: "202608",
          grade: "B+",
        },
      }),
      anItem({
        id: "CCCCCCCCCCCCCCCCCCCCCC",
        review: {
          instructor: "Lee Moss",
          rating: 5,
          termId: null,
          grade: null,
        },
      }),
    ]);
    renderQueue(client);
    const [first, second] = (await screen.findAllByRole("article")) as [
      HTMLElement,
      HTMLElement,
    ];
    expect(
      within(first).getByText(
        "Ada Brandt · rated 2 of 5 · Fall 2026 · grade B+",
      ),
    ).toBeVisible();
    expect(within(second).getByText("Lee Moss · rated 5 of 5")).toBeVisible();
  });

  it("removes and stops the author, saying only until when, and Undo lifts both", async () => {
    const until = "2027-02-09T12:00:00.000Z";
    const client = fakeClient([anItem()], {
      resolve: vi.fn(
        async (input: { id: string }): Promise<ResolveResult> => ({
          status: "ok",
          item: {
            ...anItem({ id: input.id }),
            status: "closed",
            closedAt: NOW.toISOString(),
            resolution: { decision: "remove", reason: "hate" },
            stoppedUntil: until,
          },
        }),
      ),
    });
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(await screen.findByRole("button", { name: /Remove/ }));
    const reasons = screen.getByRole("group", { name: "Remove because" });
    const stop = within(reasons).getByRole("checkbox", {
      name: "Also stop this author writing reviews for 30 days",
    });
    expect(stop).not.toBeChecked();
    await user.click(stop);
    await user.click(within(reasons).getByRole("button", { name: "Hate" }));
    expect(client.resolve).toHaveBeenCalledWith({
      id: "AAAAAAAAAAAAAAAAAAAAAA",
      textHash: "a".repeat(64),
      action: "remove",
      reason: "hate",
      authorAction: "stop",
    });
    expect(await screen.findByText("Removed: Hate")).toBeVisible();
    expect(
      screen.getByText(
        "Review in CMSC351. Author can't write reviews until Feb 9.",
      ),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Undo/ }));
    expect(client.undo).toHaveBeenCalledWith({ id: "AAAAAAAAAAAAAAAAAAAAAA" });
  });

  it("offers Chat's 7 days for a chat message, and says when nobody could be stopped", async () => {
    const client = fakeClient([
      anItem({ kind: "chat", course: "CMSC131", reasons: [] }),
    ]);
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(await screen.findByRole("button", { name: /Remove/ }));
    await user.click(
      screen.getByRole("checkbox", {
        name: "Also stop this author posting in Chat for 7 days",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Spam or an ad" }));
    // The fake answers without a stop: the account or post was gone.
    expect(
      await screen.findByText(
        /No one to stop: the account or the post is gone/,
      ),
    ).toBeVisible();
  });

  it("shows a stop on a decided item, and never who", async () => {
    const decided = anItem({
      status: "closed",
      closedAt: minutesAgo(30),
      resolution: { decision: "remove", reason: "hate" },
      stoppedUntil: "2027-02-09T12:00:00.000Z",
    });
    const client = fakeClient([], {
      queue: vi.fn(async () => ({ items: [decided], open: 0 })),
    });
    renderQueue(client, "decided");
    const card = await screen.findByRole("article");
    expect(
      within(card).getByText(
        "Removed: Hate. Author can't write reviews until Feb 9",
      ),
    ).toBeVisible();
  });

  it("removes a chat message from a pasted link, with the same Undo", async () => {
    const client = fakeClient([]);
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(
      await screen.findByRole("button", { name: "Paste a chat link" }),
    );
    const form = screen.getByRole("region", { name: "Remove a chat message" });
    const box = within(form).getByLabelText("Message link or id");
    await user.type(box, "not a link");
    await user.click(within(form).getByRole("button", { name: "Hate" }));
    expect(within(form).getByText(/That isn't a message link/)).toBeVisible();
    expect(client.chatRemove).not.toHaveBeenCalled();

    await user.clear(box);
    await user.type(
      box,
      "https://terpsicle.com/chat?term=202701&course=CMSC351&room=202701:CMSC351&thread=msg-0000001",
    );
    expect(within(form).getByText("A message in CMSC351")).toBeVisible();
    await user.click(
      within(form).getByRole("checkbox", {
        name: "Also stop this author posting in Chat for 7 days",
      }),
    );
    await user.click(within(form).getByRole("button", { name: "Hate" }));
    expect(client.chatRemove).toHaveBeenCalledWith({
      termId: "202701",
      courseCode: "CMSC351",
      messageId: "msg-0000001",
      reason: "hate",
      authorAction: "stop",
    });
    expect(await screen.findByText("Removed: Hate")).toBeVisible();
    expect(
      screen.queryByRole("region", { name: "Remove a chat message" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: /Undo/ }));
    expect(client.undo).toHaveBeenCalled();
  });

  it("says so when the pasted message isn't there", async () => {
    const client = fakeClient([], {
      chatRemove: vi.fn(
        async (): Promise<ResolveResult> => ({ status: "not-found" }),
      ),
    });
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(
      await screen.findByRole("button", { name: "Paste a chat link" }),
    );
    await user.type(
      screen.getByLabelText("Message link or id"),
      "202701:CMSC351:msg-0000001",
    );
    await user.click(screen.getByRole("button", { name: "Spam or an ad" }));
    expect(
      await screen.findByText(
        "That message isn't there, or it's already removed. Its author may have deleted it.",
      ),
    ).toBeVisible();
  });

  it("lists what was just decided under Decided", async () => {
    const client = fakeClient([anItem()]);
    const user = userEvent.setup();
    const { router } = renderQueue(client);
    await user.click(await screen.findByRole("button", { name: /Publish/ }));
    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    const views = screen.getByRole("navigation", { name: "Queue" });
    expect(
      within(views).getByRole("link", { name: /^Waiting/ }),
    ).toHaveAttribute("aria-current", "page");
    await user.click(within(views).getByRole("link", { name: "Decided" }));
    expect(router.state.location.search).toEqual({ show: "decided" });
    expect(await screen.findByRole("article")).toBeVisible();
    expect(
      within(views).getByRole("link", { name: "Decided" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("counts one less waiting after a decision, without asking for the list again", async () => {
    const client = fakeClient([
      anItem({ id: "BBBBBBBBBBBBBBBBBBBBBB" }),
      anItem(),
    ]);
    const user = userEvent.setup();
    renderQueue(client);
    const views = await screen.findByRole("navigation", { name: "Queue" });
    expect(
      await within(views).findByRole("link", { name: "Waiting (2)" }),
    ).toBeVisible();
    const [first] = await screen.findAllByRole("article");
    if (!first) throw new Error("no post");
    await user.click(within(first).getByRole("button", { name: /Publish/ }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1));
    expect(
      within(views).getByRole("link", { name: "Waiting (1)" }),
    ).toBeVisible();
    expect(client.queue).toHaveBeenCalledTimes(1);
    // The numbers have changed, so they're asked for again.
    await waitFor(() => expect(client.health).toHaveBeenCalledTimes(2));
  });

  it("decides about the words on screen, and shows the new ones when they've changed", async () => {
    const edited = anItem({
      text: "Great class. The author rewrote this just now.",
      textHash: "b".repeat(64),
      reasons: [],
    });
    let items = [anItem()];
    const client = fakeClient(items, {
      queue: vi.fn(async () => ({ items, open: 1 })),
      resolve: vi.fn(async (): Promise<ResolveResult> => {
        items = [edited];
        return { status: "changed" };
      }),
    });
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(await screen.findByRole("button", { name: /Publish/ }));
    expect(
      await screen.findByText("Its author just edited that post"),
    ).toBeVisible();
    expect(await screen.findByText(edited.text ?? "")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Publish/ }));
    expect(client.resolve).toHaveBeenLastCalledWith(
      expect.objectContaining({ textHash: edited.textHash }),
    );
  });

  it("says so plainly when an action fails, and keeps the post", async () => {
    const client = fakeClient([anItem()], {
      resolve: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(await screen.findByRole("button", { name: /Publish/ }));
    expect(await screen.findByText("Couldn't publish that")).toBeVisible();
    expect(screen.getByRole("article")).toBeVisible();
  });

  it("lists recent decisions, each with its own Undo", async () => {
    const decided = anItem({
      status: "closed",
      closedAt: minutesAgo(30),
      resolution: { decision: "remove", reason: "personal-info" },
    });
    const client = fakeClient([], {
      queue: vi.fn(async () => ({ items: [decided], open: 0 })),
    });
    const user = userEvent.setup();
    const { router } = renderQueue(client, "decided");
    const card = await screen.findByRole("article");
    expect(client.queue).toHaveBeenCalledWith(
      { status: "closed", limit: 50 },
      expect.anything(),
    );
    expect(within(card).getByText("Removed: Personal info")).toBeVisible();
    expect(within(card).getByText("decided 30 minutes ago")).toBeVisible();
    await user.click(within(card).getByRole("button", { name: /Undo/ }));
    expect(client.undo).toHaveBeenCalledWith({ id: decided.id });

    await user.click(screen.getByRole("link", { name: /^Waiting/ }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(client.queue).toHaveBeenLastCalledWith(
      { status: "open", limit: 50 },
      expect.anything(),
    );
  });

  it("asks for the rest once every post it loaded is decided", async () => {
    const [first, second] = [anItem(), anItem()];
    const client = fakeClient([first], {
      queue: vi
        .fn(async () => ({ items: [second], open: 1 }))
        .mockResolvedValueOnce({ items: [first], open: 2 }),
    });
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(await screen.findByRole("button", { name: /Publish/ }));
    await waitFor(() => expect(client.queue).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("article")).toBeVisible();
    expect(screen.queryByText(/Nothing's waiting/)).toBeNull();
  });

  it("never says nothing's waiting when the rest didn't load", async () => {
    const client = fakeClient([], {
      queue: vi.fn(async () => ({ items: [], open: 2 })),
    });
    renderQueue(client);
    expect(await screen.findByText(/The rest haven't loaded/)).toBeVisible();
    expect(screen.queryByText(/Nothing's waiting/)).toBeNull();
  });

  it("offers made-up posts only on test copies", async () => {
    const client = fakeClient([]);
    const { unmount } = renderQueue(client);
    expect(await screen.findByText(/Nothing's waiting/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add test posts" })).toBeNull();
    unmount();

    signedInAs(ADMIN, true);
    const user = userEvent.setup();
    renderQueue(client);
    await user.click(
      await screen.findByRole("button", { name: "Add test posts" }),
    );
    expect(client.samples).toHaveBeenCalled();
  });

  it("never shows an author, even if one were sent", async () => {
    // The real client: its schema drops fields the panel doesn't know.
    const payload = {
      items: [
        {
          ...anItem(),
          author: "Secret Author",
          authorId: "sauthor",
          email: "sauthor@umd.edu",
        },
      ],
      open: 1,
    };
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify(payload), {
          headers: { "Content-Type": "application/json" },
        }),
    );
    const client: AdminClient = {
      ...fakeClient([]),
      queue: (input, options) => adminApi.queue(input, { ...options, fetcher }),
    };
    renderQueue(client);
    await screen.findByRole("article");
    expect(document.body.textContent).not.toMatch(/Secret Author|sauthor/);
  });
});

const anEntry = (over: Partial<DecisionEntry> = {}): DecisionEntry => ({
  id: "CCCCCCCCCCCCCCCCCCCCCC",
  kind: "review",
  targetId: "review-9",
  stage: "model",
  verdict: "hold",
  decidedBy: "system",
  reasons: [{ code: "spam", source: "policy", action: "hold", score: 0.7 }],
  reason: null,
  latencyMs: 400,
  createdAt: minutesAgo(10),
  ...over,
});

const days = (): DecisionListResult["days"] => [
  { day: "2027-01-10", allowed: 18, held: 1, rejected: 1 },
  { day: "2027-01-09", allowed: 5, held: 2, rejected: 0 },
  { day: "2027-01-08", allowed: 0, held: 0, rejected: 0 },
];

describe("the decision log", () => {
  it("shows each day's held share against the target, and the log", async () => {
    const client = {
      decisions: vi.fn(async () => ({
        decisions: [
          anEntry(),
          anEntry({
            id: "DDDDDDDDDDDDDDDDDDDDDD",
            kind: "chat",
            stage: "human",
            verdict: "remove",
            decidedBy: "admin",
            reason: "personal-info",
            reasons: [],
          }),
        ],
        cursor: null,
        days: days(),
      })),
    } satisfies DecisionsClient;
    renderInRouter(
      <DecisionsPage filters={{}} onFilters={() => {}} client={client} />,
      "/admin/decisions",
    );
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent(/Sun, Jan 10\s*18\s*1\s*1\s*5%/);
    expect(rows[2]).toHaveTextContent("29%");
    expect(rows[3]).toHaveTextContent("–");
    expect(
      screen.getByText(/11% held for you, against a target under 5%/),
    ).toBeVisible();

    const log = screen.getByRole("list", { name: "Decision log" });
    const entries = within(log).getAllByRole("listitem");
    expect(entries[0]).toHaveTextContent(/Held.*Review.*by automatic check/);
    expect(entries[0]).toHaveTextContent("Spam or an ad");
    expect(entries[1]).toHaveTextContent(/Removed.*Chat message.*by you/);
    expect(entries[1]).toHaveTextContent("Personal info");
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  });

  it("filters through the URL, and pages with Show older", async () => {
    const client = {
      decisions: vi.fn(async (input: { cursor?: string }) => ({
        decisions: input.cursor
          ? [anEntry({ id: "EEEEEEEEEEEEEEEEEEEEEE", targetId: "older" })]
          : [anEntry()],
        cursor: input.cursor
          ? null
          : "2027-01-10T11:50:00.000Z~CCCCCCCCCCCCCCCCCCCCCC",
        days: days(),
      })),
    } satisfies DecisionsClient;
    const onFilters = vi.fn();
    const user = userEvent.setup();
    renderInRouter(
      <DecisionsPage
        filters={{ surface: "chat" }}
        onFilters={onFilters}
        client={client}
      />,
      "/admin/decisions?surface=chat",
    );
    await screen.findByRole("heading", { level: 1, name: "Decisions" });
    expect(client.decisions).toHaveBeenCalledWith(
      { surface: "chat", stage: undefined, verdict: undefined, limit: 50 },
      expect.anything(),
    );
    await user.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText("older")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();

    await user.click(screen.getByRole("combobox", { name: "Stage" }));
    await user.click(await screen.findByRole("option", { name: "You" }));
    expect(onFilters).toHaveBeenCalledWith({ surface: "chat", stage: "human" });
  });

  it("says when older decisions didn't load, keeping the newer, and tries again", async () => {
    let olderFails = true;
    const client = {
      decisions: vi.fn(async (input: { cursor?: string }) => {
        if (input.cursor && olderFails) {
          olderFails = false;
          throw new ApiCallError("unavailable");
        }
        return {
          decisions: input.cursor
            ? [anEntry({ id: "EEEEEEEEEEEEEEEEEEEEEE", targetId: "older" })]
            : [anEntry()],
          cursor: input.cursor
            ? null
            : "2027-01-10T11:50:00.000Z~CCCCCCCCCCCCCCCCCCCCCC",
          days: days(),
        };
      }),
    } satisfies DecisionsClient;
    const user = userEvent.setup();
    renderInRouter(
      <DecisionsPage filters={{}} onFilters={() => {}} client={client} />,
      "/admin/decisions",
    );
    await user.click(await screen.findByRole("button", { name: "Show older" }));
    expect(
      await screen.findByText(
        "Couldn't load older decisions. Terpsicle didn't answer the way it should. Try again.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Couldn't load decisions/)).toBeNull();
    expect(screen.getByText("review-9")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText("older")).toBeVisible();
    expect(screen.queryByText(/Couldn't load older/)).toBeNull();
  });
});
