import { notifyManager } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODERATION_POLICY } from "~/core/moderation";
import {
  CHAT_PROTOCOL_VERSION,
  type ChatClientFrame,
  type ChatLatestMessage,
  type ChatMessage,
  type ChatServerFrame,
  type ChatUnreadRoom,
  COURSE_INDEX_MANIFEST_KEY,
  calendarKey,
  courseRoomId,
  courseSearchKey,
  deptChunkKey,
  type MeUser,
  manifestKey,
  professorRoomId,
  sectionRoomId,
  TERMS_KEY,
} from "~/core/schema";
import { AppFrame } from "~/features/site/app-frame";
import {
  aChatAuthor,
  aChatMessage,
  aCourse,
  aCourseIndexManifest,
  aCourseSearchFile,
  aDeptChunk,
  aManifest,
  aManifestDepartment,
  aPlan,
  aPlanCourse,
  aPublishedCalendar,
  aSection,
  aSettingsDoc,
  aTerm,
  aTermsFile,
  FIXTURE_HASH,
  FIXTURE_NOW,
  fixtureTermId,
} from "~/fixtures";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { resetPageSource } from "~/lib/published-source";
import { chatApi } from "~/server/fns/chat-api";
import { createMemoryDataSource } from "~/state/data-source";
import {
  createMemoryQueryStorage,
  setQueryStorage,
} from "~/state/query/persister";
import { connectPublished } from "~/state/query/published";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { FLAGS_OFF, useAccount } from "../auth/account-store";
import {
  ACCOUNT_PREFS_WAIT_MS,
  resetSyncedPrefsForTests,
  settleAccountPrefs,
} from "../prefs/synced-prefs";
import { SYNC_UPLOADED_EVENT } from "../sync/status";
import type { ChatApi } from "./chat-client";
import {
  chatQueryClient,
  listLive,
  setChatHomeDeps,
  useChatHome,
} from "./chat-home";
import { ChatPage } from "./chat-page";
import { type ChatTarget, type ChatView, targetLocation } from "./nav";
import { chatKeys } from "./queries";
import { chatUnreadQuery } from "./unread-query";
import { forgetUnsent } from "./unsent";

const USER: MeUser = {
  id: "tstudent",
  name: "Test Student",
  email: "tstudent@terpmail.umd.edu",
  isAdmin: false,
  createdAt: FIXTURE_NOW,
};

const cmsc351 = aCourse({
  code: "CMSC351",
  title: "Algorithms",
  sections: [
    aSection({ code: "0101", instructors: ["Ada Brandt"] }),
    aSection({ code: "0201", instructors: ["Lee Moss"] }),
  ],
});

const cmsc330 = aCourse({ code: "CMSC330", title: "Programming Languages" });

/** Published data: the terms, CMSC's manifest entry and its chunk. */
const files: Record<string, unknown> = {
  [TERMS_KEY]: aTermsFile({ terms: [aTerm()] }),
  [manifestKey(fixtureTermId)]: aManifest({
    departments: [aManifestDepartment({ code: "CMSC", hash: FIXTURE_HASH })],
  }),
  [deptChunkKey(fixtureTermId, "CMSC", FIXTURE_HASH)]: aDeptChunk({
    courses: [cmsc351, cmsc330],
  }),
  // The course index lists every term's courses: CMSC352 isn't in this one.
  [COURSE_INDEX_MANIFEST_KEY]: aCourseIndexManifest(),
  [courseSearchKey(FIXTURE_HASH)]: aCourseSearchFile({
    courses: [
      ["CMSC351", "Algorithms", 3, 3, []],
      ["CMSC352", "Algorithms II", 3, 3, []],
    ],
  }),
};

const section0101 = sectionRoomId(fixtureTermId, "CMSC351", "0101");

function fakeClient(
  unread: ChatUnreadRoom[] = [],
  latest: ChatLatestMessage[] = [],
) {
  const client = {
    sync: {
      pull: vi.fn(async () => ({
        status: "ok" as const,
        cursor: 1,
        more: false,
        docs: [
          {
            kind: "plan" as const,
            id: "plan_fixture_a",
            rev: 1,
            updatedAt: FIXTURE_NOW,
            body: aPlan({
              courses: [
                aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" }),
              ],
            }),
          },
        ],
      })),
      push: vi.fn(),
    },
    chat: {
      unread: vi.fn(async () => ({ rooms: unread })),
      follow: vi.fn(async () => ({ status: "ok" as const })),
      unfollow: vi.fn(async () => ({ status: "ok" as const })),
      mute: vi.fn(async () => ({ status: "ok" as const })),
      members: vi.fn(),
      latest: vi.fn(async () => ({ latest })),
      joins: vi.fn(async () => ({
        status: "ok" as const,
        following: false,
        joins: [],
      })),
    },
    reports: { create: vi.fn() },
  };
  setChatHomeDeps({ client: client as unknown as ChatApi });
  return client;
}

/** The page under a router (its header links to the products). */
async function page(first: ChatView = {}) {
  const go = vi.fn();
  let show: (view: ChatView) => void = () => undefined;
  const root = createRootRoute({
    component: () => (
      <TooltipProvider delayDuration={0}>
        <AppFrame>
          <Outlet />
        </AppFrame>
        <Toaster />
      </TooltipProvider>
    ),
  });
  const chat = createRoute({
    getParentRoute: () => root,
    path: "/chat",
    component: function Chat() {
      const [view, setView] = useState(first);
      show = setView;
      return <ChatPage view={view} go={go} />;
    },
  });
  const elsewhere = createRoute({
    getParentRoute: () => root,
    path: "/privacy",
    component: () => <p>Another page</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([chat, elsewhere]),
    history: createMemoryHistory({ initialEntries: ["/chat"] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  /** Another address opens, as a press in the list or Back does it. */
  const open = (view: ChatView) => act(() => show(view));
  /** Out of Chat to another page, and back. */
  const leave = () => act(() => router.navigate({ to: "/privacy" }));
  const back = () => act(() => router.navigate({ to: "/chat" }));
  return { go, open, leave, back, user: userEvent.setup() };
}

beforeEach(() => {
  // The page's queries read these files, saved to memory, not IndexedDB.
  setQueryStorage(createMemoryQueryStorage());
  connectPublished(createMemoryDataSource(files));
  useChatHome.setState({
    status: "idle",
    terms: [],
    termId: null,
    chatTermId: null,
    pastTerms: [],
    reading: null,
    courses: new Map(),
    live: {},
    viewing: null,
    follows: {},
    mutes: {},
  });
});

afterEach(async () => {
  // The page goes first: closing puts words that never left back in a field,
  // a moment after.
  cleanup();
  await Promise.resolve();
  await Promise.resolve();
  forgetUnsent();
  connectPublished(null);
  resetPageSource();
  setQueryStorage(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function onAPhone() {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

/** Sockets that never open: a room stays "connecting", in its loading shape. */
function quietSockets() {
  class QuietSocket {
    readyState = 0;
    send() {}
    close() {}
    addEventListener() {}
  }
  vi.stubGlobal("WebSocket", QuietSocket);
  // Room info asks who's here.
  vi.spyOn(chatApi, "members").mockResolvedValue({
    status: "ok",
    members: [],
    total: 0,
  });
}

/**
 * Sockets that let you into every room you ask for, each with `messages` of
 * its own; `serve` sends all of them a frame, and `drop` cuts them off for
 * good. With `more`, older pages are asked for and never come.
 */
function servedSockets(
  messages: readonly ChatMessage[],
  { more = false }: { more?: boolean } = {},
) {
  const open = new Set<(frame: ChatServerFrame) => void>();
  const drops = new Set<() => void>();
  let up = true;
  let sockets = 0;
  let histories = 0;
  const looks: (string | null)[] = [];
  class ServedSocket {
    readyState = 0;
    #on: Record<string, ((event: { data?: unknown }) => void)[]> = {};
    constructor() {
      sockets++;
      open.add(this.#serve);
      drops.add(() => {
        this.readyState = 3;
        for (const l of this.#on.close ?? []) l({});
      });
      queueMicrotask(() => {
        if (!up) return;
        this.readyState = 1;
        for (const l of this.#on.open ?? []) l({});
      });
    }
    #serve = (frame: ChatServerFrame) => {
      for (const l of this.#on.message ?? [])
        l({ data: JSON.stringify(frame) });
    };
    send(data: string) {
      if (data === "ping") return;
      const frame = JSON.parse(data) as ChatClientFrame;
      if (frame.type === "looking") looks.push(frame.room);
      if (frame.type === "hello")
        this.#serve({
          type: "welcome",
          protocol: CHAT_PROTOCOL_VERSION,
          you: { directoryId: USER.id, name: USER.name },
          rooms: frame.rooms.map((room) => ({
            room,
            members: 3,
            unread: 0,
            writable: true,
          })),
        });
      if (frame.type === "history") {
        histories++;
        if (more && frame.before) return;
        this.#serve({
          type: "page",
          req: frame.req,
          room: frame.room,
          messages: messages.filter((m) => m.room === frame.room),
          more,
        });
      }
    }
    close() {
      open.delete(this.#serve);
    }
    addEventListener(
      type: string,
      listener: (event: { data?: unknown }) => void,
    ) {
      this.#on[type] = [...(this.#on[type] ?? []), listener];
    }
  }
  vi.stubGlobal("WebSocket", ServedSocket);
  return {
    /** How many have been opened, and pages of messages asked for. */
    sockets: () => sockets,
    histories: () => histories,
    /** Which room they've been told is on screen, in order. */
    looks: () => looks,
    serve: (frame: ChatServerFrame) =>
      act(() => {
        for (const send of open) send(frame);
      }),
    drop: () =>
      act(() => {
        up = false;
        for (const cut of [...drops]) cut();
      }),
  };
}

const signedIn = () =>
  useAccount.setState({
    status: "signed-in",
    flags: { ...FLAGS_OFF, signIn: true, chat: "on" },
    user: USER,
  });

describe("ChatPage", () => {
  it("is the front door while you're signed out: what's kept, and what classmates see", async () => {
    useAccount.setState({
      status: "signed-out",
      flags: { ...FLAGS_OFF, signIn: true, chat: "on" },
      user: null,
    });
    await page();
    expect(
      screen.getByRole("heading", {
        name: "Chat rooms for your classes",
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Classmates see your name from Google/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/There are no profile pictures/),
    ).toBeInTheDocument();
    expect(screen.getByText(/delete them/)).toBeInTheDocument();
    // Where rooms come from, in words someone new knows: Schedule, not "sync".
    expect(
      screen.getByText(/Your rooms come from the classes you add in Schedule/),
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).not.toHaveTextContent(/sync/i);
  });

  it("names the course you came to join while you're signed out", async () => {
    useAccount.setState({
      status: "signed-out",
      flags: { ...FLAGS_OFF, signIn: true, chat: "on" },
      user: null,
    });
    await page({ term: "202701", course: "CMSC351", join: 1 });
    expect(
      screen.getByText(
        "Sign in to join CMSC351's room and talk with the people in your classes.",
      ),
    ).toBeInTheDocument();
  });

  it("says so, quietly, while Chat is off", async () => {
    useAccount.setState({ status: "signed-out", flags: FLAGS_OFF, user: null });
    await page();
    expect(screen.getByText(/Chat isn't open yet/)).toBeInTheDocument();
  });

  it("lists your classes with your rooms by name, their newest message, and an unread mark", async () => {
    signedIn();
    const client = fakeClient(
      [
        {
          room: section0101,
          courseCode: "CMSC351",
          lastSeq: 5,
          unread: 3,
          lastMessageAt: FIXTURE_NOW,
          muted: false,
        },
        {
          room: courseRoomId(fixtureTermId, "CMSC351"),
          courseCode: "CMSC351",
          lastSeq: 2,
          unread: 1,
          lastMessageAt: FIXTURE_NOW,
          muted: false,
        },
        {
          room: professorRoomId(fixtureTermId, "CMSC351", ["Ada Brandt"]),
          courseCode: "CMSC351",
          lastSeq: 9,
          unread: 4,
          lastMessageAt: FIXTURE_NOW,
          muted: true,
        },
      ],
      [
        {
          id: "msg_latest_01",
          room: section0101,
          author: aChatAuthor({ directoryId: "alexk", name: "Alex Kim" }),
          text: "anyone get 3b?",
          deleted: false,
          createdAt: FIXTURE_NOW,
        },
        {
          id: "msg_latest_02",
          room: courseRoomId(fixtureTermId, "CMSC351"),
          author: aChatAuthor({ directoryId: "samlee", name: "Sam Lee" }),
          text: "",
          deleted: true,
          createdAt: FIXTURE_NOW,
        },
      ],
    );
    const { go, user } = await page();
    const list = await screen.findByRole("list", { name: "Your classes" });
    const rows = within(list)
      .getAllByRole("button")
      .map((b) => b.textContent);
    // The course is a heading over its rooms, not somewhere else to go.
    expect(
      within(list).getByRole("heading", {
        level: 3,
        name: /^CMSC351\s*Algorithms$/,
      }),
    ).toBeInTheDocument();
    expect(rows).toEqual(["Everyone", "Brandt's Sections", "Section 0101"]);
    // The heading is the group's strongest line (the kit's group heading,
    // not a section's quiet label), with the course's dot before its code.
    const heading = within(list).getByRole("heading", { level: 3 });
    expect(heading.querySelector(".emph-heading")).not.toBeNull();
    expect(heading.querySelectorAll("[data-course-dot]")).toHaveLength(1);
    // One gliding fill for every class's rooms, so the hover slides across
    // a class's heading to the next class's rooms; a fill per class dropped
    // at each heading and faded in again (review round 14).
    const glide = list.closest("[data-glide]");
    expect(glide).not.toBeNull();
    expect(glide?.querySelectorAll("[data-glide-fill]")).toHaveLength(1);
    expect(list.querySelectorAll("[data-glide]")).toHaveLength(0);
    // Each room's newest message, not a summary, asked once per course.
    expect(await within(list).findByText("Alex: anyone get 3b?")).toBeVisible();
    expect(within(list).getByText("Message deleted by author")).toBeVisible();
    expect(client.chat.latest).toHaveBeenCalledTimes(1);
    // Unread in Chat's blue, with its count; muted, a bell.
    const row = (id: string) =>
      document.querySelector(`[data-room-row="${id}"]`) as HTMLElement;
    expect(
      row(courseRoomId(fixtureTermId, "CMSC351")).querySelector(
        "[data-unread-mark]",
      ),
    ).toHaveTextContent("1");
    expect(
      within(row(section0101)).getByText("3 unread", { exact: false }),
    ).toBeInTheDocument();
    const muted = row(
      professorRoomId(fixtureTermId, "CMSC351", ["Ada Brandt"]),
    );
    expect(within(muted).getByLabelText("Muted")).toBeInTheDocument();
    expect(muted.querySelector("[data-unread-mark]")).toBeNull();
    // With one schedule there's no other to take rooms from.
    expect(
      screen.queryByRole("button", { name: /^Rooms from/ }),
    ).not.toBeInTheDocument();
    await user.click(
      within(list).getByRole("button", { name: "Section 0101" }),
    );
    expect(go).toHaveBeenCalledWith({ course: "CMSC351", room: section0101 });

    // A right click on a row: mark read (it has unread), and mute.
    fireEvent.contextMenu(row(section0101));
    let menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Mark read", "Mute this room"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Mark read" }));
    await waitFor(() =>
      expect(row(section0101).querySelector("[data-unread-mark]")).toBeNull(),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.contextMenu(row(section0101));
    menu = await screen.findByRole("menu");
    await user.click(
      within(menu).getByRole("menuitem", { name: "Mute this room" }),
    );
    expect(client.chat.mute).toHaveBeenCalledWith({
      termId: fixtureTermId,
      courseCode: "CMSC351",
      roomId: section0101,
      muted: true,
    });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("makes another plan main from Rooms from, with Undo", async () => {
    signedIn();
    const client = fakeClient();
    const planA = aPlan({
      courses: [aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" })],
    });
    const planB = aPlan({
      id: "plan_fixture_b",
      name: "Schedule B",
      order: 1,
      courses: [aPlanCourse({ courseCode: "CMSC351", sectionCode: "0201" })],
    });
    const settings = aSettingsDoc();
    // The fake's own type only knows plan docs.
    (client.sync.pull as ReturnType<typeof vi.fn>).mockResolvedValue({
      status: "ok",
      cursor: 3,
      more: false,
      docs: [
        {
          kind: "plan",
          id: planA.id,
          rev: 1,
          updatedAt: FIXTURE_NOW,
          body: planA,
        },
        {
          kind: "plan",
          id: planB.id,
          rev: 2,
          updatedAt: FIXTURE_NOW,
          body: planB,
        },
        {
          kind: "settings",
          id: "settings",
          rev: 3,
          updatedAt: FIXTURE_NOW,
          body: settings,
        },
      ],
    });
    client.sync.push.mockResolvedValue({
      results: [{ kind: "settings", id: "settings", status: "ok", rev: 4 }],
    });
    const { user } = await page();
    const term = aTerm().name;
    await user.click(
      await screen.findByRole("button", {
        name: "Rooms from Schedule A, your main schedule",
      }),
    );
    // The plans are a group headed by the term (the menu's title too).
    expect(
      screen.getByRole("group", { name: `${term} · your main schedule` }),
    ).toBeVisible();
    await user.click(screen.getByRole("menuitemradio", { name: "Schedule B" }));
    const pushed = client.sync.push.mock.calls[0]?.[0] as {
      docs: { body: { mainPlans: unknown; chatPlans: unknown } }[];
    };
    const mainPlans = { [fixtureTermId]: planB.id };
    // Both names, so a build from before main plans still reads it.
    expect(pushed.docs[0]?.body).toMatchObject({
      mainPlans,
      chatPlans: mainPlans,
    });
    expect(
      await screen.findByText(`Schedule B is your main schedule for ${term}`),
    ).toBeInTheDocument();
    const from = screen.getByRole("button", {
      name: "Rooms from Schedule B, your main schedule",
    });
    // Schedule's name in Chat wears Schedule's mark (docs/DESIGN.md §7.9).
    expect(
      from.querySelector('[data-integration="schedule"]'),
    ).toHaveTextContent("Schedule B");
    // An Undo that doesn't save says so: Schedule and Plan still use B.
    client.sync.push.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByText("We couldn't change your main schedule back.");
    client.sync.push.mockClear();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(client.sync.push).toHaveBeenCalledTimes(1));
    const undone = client.sync.push.mock.calls[0]?.[0] as {
      docs: { body: { mainPlans: unknown } }[];
    };
    expect(undone.docs[0]?.body.mainPlans).toEqual({
      [fixtureTermId]: planA.id,
    });
  });

  it("names the page once, puts the term in the bar, and opens the newest room on a desktop", async () => {
    localStorage.removeItem("terpsicle:chat-last-room");
    signedIn();
    fakeClient([
      {
        room: section0101,
        courseCode: "CMSC351",
        lastSeq: 5,
        unread: 3,
        lastMessageAt: FIXTURE_NOW,
        muted: false,
      },
    ]);
    const { go } = await page();
    // No blank pane: in place of the list's own path, so Back skips it.
    await waitFor(() =>
      expect(go).toHaveBeenCalledWith({ room: section0101 }, { replace: true }),
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chat" }),
    ).toBeInTheDocument();
    // The family bar, the page's first header.
    expect(screen.getAllByRole("banner")[0]).toHaveTextContent(aTerm().name);
  });

  it("opens the room you were last in on this device", async () => {
    localStorage.setItem("terpsicle:chat-last-room", section0101);
    signedIn();
    fakeClient();
    const { go } = await page();
    await waitFor(() =>
      expect(go).toHaveBeenCalledWith({ room: section0101 }, { replace: true }),
    );
    localStorage.removeItem("terpsicle:chat-last-room");
  });

  it("on a phone, says what Chat is first, and Find a course brings the finder", async () => {
    onAPhone();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    const { user } = await page();
    expect(
      await screen.findByRole("heading", {
        name: /^No .*classes yet$/,
      }),
    ).toBeInTheDocument();
    // The first-visit template: View schedule filled, Find a course beside it.
    expect(
      screen.getByRole("link", { name: "View schedule" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Find a course" }));
    expect(
      screen.getByRole("searchbox", { name: "Find a course's chat" }),
    ).toHaveFocus();
  });

  it("shows and hides the finder from the list's own button, and says which", async () => {
    signedIn();
    fakeClient();
    const { user } = await page();
    const find = await screen.findByRole("button", { name: "Find a course" });
    expect(find).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("searchbox")).toBeNull();
    await user.click(find);
    expect(
      await screen.findByRole("searchbox", { name: "Find a course's chat" }),
    ).toHaveFocus();
    expect(find).toHaveAttribute("aria-expanded", "true");
    await user.click(find);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(find).toHaveAttribute("aria-expanded", "false");
  });

  it("on a phone, opens What's allowed as a sheet, from the composer or from Options", async () => {
    onAPhone();
    quietSockets();
    signedIn();
    fakeClient();
    const { user } = await page({ course: "CMSC351", room: "0101" });
    const allowed = await screen.findByRole("button", {
      name: "What's allowed",
    });
    expect(allowed).toHaveAttribute("aria-expanded", "false");
    await user.click(allowed);
    const sheet = await screen.findByRole("dialog", { name: "What's allowed" });
    expect(
      within(sheet).getByText(MODERATION_POLICY.chat.intro),
    ).toBeInTheDocument();
    expect(allowed).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(allowed).toHaveAttribute("aria-expanded", "false"),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /^What's allowed/ }),
    );
    const again = await screen.findByRole("dialog", { name: "What's allowed" });
    expect(
      within(again).getByText(MODERATION_POLICY.chat.intro),
    ).toBeInTheDocument();
  });

  it("on a phone, leaves the screen to the messages while you write, and brings the rest back after", async () => {
    onAPhone();
    quietSockets();
    signedIn();
    fakeClient();
    const { user } = await page({ course: "CMSC351", room: "0101" });
    const field = await screen.findByRole("textbox", { name: /^Message/ });
    const allowed = () =>
      screen.queryByRole("button", { name: "What's allowed" });
    expect(allowed()).toBeVisible();
    await user.click(field);
    expect(allowed()).toBeNull();
    // Still a tap away, with the term and feedback the frame's bar would hold.
    await user.click(screen.getByRole("button", { name: "Options" }));
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent(aTerm().name);
    expect(
      within(menu).getByRole("menuitem", { name: /^What's allowed/ }),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: "Send feedback" }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    act(() => field.blur());
    await waitFor(() => expect(allowed()).toBeVisible());
  });

  it("opens a room beside the list, which stays the one sidebar and lists only your rooms", async () => {
    quietSockets();
    signedIn();
    // A room with messages: an empty one has none on their way.
    fakeClient([
      {
        room: section0101,
        courseCode: "CMSC351",
        lastSeq: 5,
        unread: 0,
        lastMessageAt: FIXTURE_NOW,
        muted: false,
      },
    ]);
    await page({ course: "CMSC351", room: "0101" });
    const nav = screen.getByRole("navigation", { name: "Rooms" });
    const list = await within(nav).findByRole("list", { name: "Your classes" });
    // Your section's room is the open one; another section's isn't listed.
    expect(
      await within(list).findByRole("button", { name: "Section 0101" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("button", { name: "Section 0201" })).toBeNull();
    expect(screen.queryByText(/Add it to one of yours/)).toBeNull();
    // The room in its own shape while it connects: the header, messages
    // on their way, and a composer you can already type in.
    const room = await screen.findByRole("region", {
      name: "CMSC351 · Section 0101",
    });
    expect(
      within(room).getByRole("heading", { name: "Section 0101" }),
    ).toBeInTheDocument();
    expect(
      within(room).getByRole("status", { name: "Loading messages" }),
    ).toBeInTheDocument();
    const field = within(room).getByRole("textbox", { name: /^Message/ });
    expect(field).toBeEnabled();
    expect(within(room).getByRole("button", { name: "Send" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("shows the open room's row in a list it's out of sight in, once, and leaves your scrolling alone", async () => {
    quietSockets();
    signedIn();
    fakeClient();
    // A list 100px tall, and rows 100px apart: Everyone fills it.
    const at = (el: Element) =>
      el.matches("[data-panel-body]")
        ? 0
        : 100 *
          [...document.querySelectorAll("[data-room-row]")].findIndex((r) =>
            r.contains(el),
          );
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return new DOMRect(0, at(this), 100, 100);
      },
    );
    const scrolled: string[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
      this: Element,
    ) {
      scrolled.push(
        this.closest("[data-room-row]")?.getAttribute("data-room-row") ?? "",
      );
    });
    const { open } = await page({ course: "CMSC351", room: "0101" });
    await screen.findByRole("button", { name: "Section 0101" });
    await waitFor(() => expect(scrolled).toEqual([section0101]));
    // The list changing under you never moves it again.
    act(() => {
      useChatHome.setState({ mutes: { [section0101]: true } });
    });
    expect(scrolled).toEqual([section0101]);
    // A row in sight, as any you can press is, stays where it is.
    open({ course: "CMSC351", room: "everyone" });
    expect(screen.getByRole("button", { name: "Everyone" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(scrolled).toEqual([section0101]);
  });

  it("on a phone, the room covers the list, which stays underneath for Back", async () => {
    quietSockets();
    onAPhone();
    signedIn();
    fakeClient();
    await page({ course: "CMSC351", room: "0101" });
    const room = await screen.findByRole("region", {
      name: "CMSC351 · Section 0101",
    });
    expect(
      within(room).getByRole("link", { name: "Back to Your classes" }),
    ).toBeInTheDocument();
    const nav = document.querySelector('nav[aria-label="Rooms"]');
    expect(nav).toBeInTheDocument();
    expect(nav).not.toBeVisible();
  });

  it("opens a course's room for everyone from its path, and nothing for a path that names no room", async () => {
    quietSockets();
    signedIn();
    fakeClient();
    await page({ course: "CMSC351", room: "everyone" });
    expect(
      await screen.findByRole("region", { name: "CMSC351 · Everyone" }),
    ).toBeInTheDocument();
  });

  it("opens the list, joining nothing, from a link to another term's chat", async () => {
    signedIn();
    const client = fakeClient();
    // Chat's term is Spring 2027, the only one listed; Fall 2027 is to come.
    const { go } = await page({ term: "202708", course: "CMSC351", join: 1 });
    await vi.waitFor(() =>
      expect(go).toHaveBeenCalledWith({}, { replace: true }),
    );
    expect(client.chat.follow).not.toHaveBeenCalled();
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("waits for a first sign-in's upload before it says you have no classes", async () => {
    signedIn();
    resetSyncedPrefsForTests();
    const client = fakeClient();
    const mine = await client.sync.pull();
    client.sync.pull.mockClear();
    client.sync.pull.mockResolvedValueOnce({ ...mine, docs: [] });
    await page();
    await waitFor(() => expect(client.sync.pull).toHaveBeenCalledOnce());
    await waitFor(() => expect(client.chat.unread).toHaveBeenCalledOnce());
    // The account has nothing yet, and this device is still sending.
    expect(
      screen.getByRole("status", { name: "Loading your classes" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No .* classes yet/)).toBeNull();

    act(() => {
      window.dispatchEvent(new Event(SYNC_UPLOADED_EVENT));
      settleAccountPrefs();
    });
    expect(
      await screen.findByRole("button", { name: /^Section 0101/ }),
    ).toBeInTheDocument();
    expect(client.sync.pull).toHaveBeenCalledTimes(2);
    // Its rooms' counts too: the ones asked for at once were from before.
    await waitFor(() => expect(client.chat.unread).toHaveBeenCalledTimes(2));
  });

  it("says you have no classes as soon as there's nothing on its way, sent or not", async () => {
    signedIn();
    resetSyncedPrefsForTests();
    const client = fakeClient();
    const mine = await client.sync.pull();
    client.sync.pull.mockClear();
    client.sync.pull.mockResolvedValue({ ...mine, docs: [] });
    await page();
    // The first step ends the same way with nothing to send, offline, or
    // refused: no upload, and nothing more to ask.
    act(() => settleAccountPrefs());
    expect(await screen.findByText(/No .* classes yet/)).toBeInTheDocument();
    expect(client.sync.pull).toHaveBeenCalledOnce();

    // A retry gets there later: your classes come in without a reload.
    client.sync.pull.mockResolvedValue(mine);
    act(() => void window.dispatchEvent(new Event(SYNC_UPLOADED_EVENT)));
    expect(
      await screen.findByRole("button", { name: /^Section 0101/ }),
    ).toBeInTheDocument();
  });

  it("stops waiting for an upload that never answers", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signedIn();
      resetSyncedPrefsForTests();
      const client = fakeClient();
      const mine = await client.sync.pull();
      client.sync.pull.mockResolvedValue({ ...mine, docs: [] });
      await page();
      await act(() => vi.advanceTimersByTimeAsync(ACCOUNT_PREFS_WAIT_MS));
      expect(await screen.findByText(/No .* classes yet/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("with no classes yet, finds any course and opens its room, with ↵", async () => {
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    const { go, user } = await page();
    expect(
      await screen.findByRole("heading", {
        name: /^No .*classes yet$/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View schedule" })).toHaveAttribute(
      "href",
      "/schedule",
    );

    // On a desktop the finder is already in the list, so the pane doesn't
    // offer it again.
    expect(screen.queryByRole("button", { name: "Find a course" })).toBeNull();
    const box = screen.getByRole("searchbox", { name: "Find a course's chat" });
    await user.type(box, "algorithms");
    const results = await screen.findByRole("list", { name: "Courses" });
    expect(
      within(results)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["CMSC351Algorithms", "CMSC352Algorithms II"]);
    // Its words are the row's whole: no tooltip says them over the next one,
    // so the box is where Enter's pick is said.
    expect(results.querySelector("[data-tooltip]")).toBeNull();
    expect(box.closest("[data-tooltip]")).toHaveAttribute(
      "data-tooltip",
      "Search by course code or title. Enter opens the top course",
    );

    await user.type(box, "{Enter}");
    await vi.waitFor(() =>
      expect(go).toHaveBeenCalledWith({
        course: "CMSC351",
        room: courseRoomId(fixtureTermId, "CMSC351"),
      }),
    );
  });

  it("⌘K focuses the finder that's there with no classes yet", async () => {
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    const { user } = await page();
    const box = await screen.findByRole("searchbox", {
      name: "Find a course's chat",
    });
    expect(box).not.toHaveFocus();
    expect(box).toHaveAttribute("data-shortcut", "Ctrl+K");
    await user.keyboard("{Control>}k{/Control}");
    expect(box).toHaveFocus();
    // Again with words in it: they're selected, so typing replaces them.
    await user.keyboard("cmsc351");
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("stat4");
    expect(box).toHaveValue("stat4");
  });

  it("⌘K brings the finder in above your classes, focused, until a room opens", async () => {
    signedIn();
    fakeClient();
    const { go, user } = await page();
    const nav = screen.getByRole("navigation", { name: "Rooms" });
    const list = await within(nav).findByRole("list", { name: "Your classes" });
    expect(within(nav).queryByRole("searchbox")).toBeNull();
    await user.keyboard("{Control>}k{/Control}");
    const box = within(nav).getByRole("searchbox", {
      name: "Find a course's chat",
    });
    expect(box).toHaveFocus();
    expect(
      box.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.keyboard("cmsc351");
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("stat4");
    expect(box).toHaveValue("stat4");
    await user.clear(box);
    await user.type(box, "algorithms{Enter}");
    await vi.waitFor(() =>
      expect(go).toHaveBeenCalledWith({
        course: "CMSC351",
        room: courseRoomId(fixtureTermId, "CMSC351"),
      }),
    );
  });

  it("says it couldn't load a course, not that it has no chat, and tries again", async () => {
    // MATH's file doesn't answer: that says nothing about MATH140.
    const withMath = {
      ...files,
      [manifestKey(fixtureTermId)]: aManifest({
        departments: [
          aManifestDepartment({ code: "CMSC", hash: FIXTURE_HASH }),
          aManifestDepartment({ code: "MATH", hash: FIXTURE_HASH }),
        ],
      }),
      [courseSearchKey(FIXTURE_HASH)]: aCourseSearchFile({
        courses: [["MATH140", "Calculus I", 4, 4, []]],
      }),
    };
    const math = {
      ...withMath,
      [deptChunkKey(fixtureTermId, "MATH", FIXTURE_HASH)]: aDeptChunk({
        dept: "MATH",
        courses: [aCourse({ code: "MATH140", title: "Calculus I" })],
      }),
    };
    connectPublished(createMemoryDataSource(withMath));
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    const { go, open, user } = await page();
    await user.type(
      await screen.findByRole("searchbox", { name: "Find a course's chat" }),
      "math140",
    );
    await user.click(await screen.findByRole("button", { name: /^MATH140/ }));
    await screen.findByText(/^We couldn't load MATH140\./);
    expect(screen.queryByText(/isn't offered/)).toBeNull();
    expect(go).not.toHaveBeenCalled();

    // Its room, by a link, says the same, until the file answers.
    open({ course: "MATH140", room: "everyone" });
    await screen.findByText(/^We couldn't load MATH140's rooms\./);
    expect(screen.queryByText(/has no chat this term/)).toBeNull();
    connectPublished(createMemoryDataSource(math));
    for (const retry of screen.getAllByRole("button", { name: "Try again" }))
      if (retry.isConnected) await user.click(retry);
    await waitFor(() =>
      expect(useChatHome.getState().courses.has("MATH140")).toBe(true),
    );
    expect(screen.queryByText(/We couldn't load MATH140's/)).toBeNull();
  });

  it("says so when a course found has no rooms this term", async () => {
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    const { go, user } = await page();
    await user.type(
      await screen.findByRole("searchbox", { name: "Find a course's chat" }),
      "cmsc352",
    );
    await user.click(await screen.findByRole("button", { name: /^CMSC352/ }));
    expect(
      await screen.findByText(
        `CMSC352 isn't offered in ${aTerm().name}, so it has no chat this term.`,
      ),
    ).toBeInTheDocument();
    expect(go).not.toHaveBeenCalled();
  });
  it("joins a course you opened from the bar where you'd write, and leaves it from Options with undo", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    const { user } = await page({ course: "CMSC351", room: "everyone" });
    // Not yours yet, but it's in the list while it's open.
    const list = await screen.findByRole("list", { name: "Your classes" });
    expect(
      await within(list).findByRole("button", { name: "Everyone" }),
    ).toHaveAttribute("aria-current", "page");
    const bar = await screen.findByRole("region", { name: "Join this room" });
    expect(bar).toHaveTextContent("You're reading CMSC351 · Everyone");
    expect(screen.queryByRole("textbox", { name: /^Message/ })).toBeNull();
    // The one Join there is.
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(client.chat.follow).toHaveBeenCalledWith({
      termId: fixtureTermId,
      courseCode: "CMSC351",
    });
    // The field takes its place, ready to type in.
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /^Message/ })).toHaveFocus(),
    );
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    // The room's one button: Options, with its label, as a menu.
    expect(screen.getByRole("button", { name: "Options" })).toHaveTextContent(
      "Options",
    );
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Leave CMSC351 chat" }),
    );
    expect(client.chat.unfollow).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    // Focus back on Options: the menu has finished closing.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Options" })).toHaveFocus(),
    );
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(client.chat.follow).toHaveBeenCalledTimes(2);
    // You're back, but a toast's press isn't a wish to write: the field
    // doesn't take focus (a phone's keyboard would come up).
    expect(
      await screen.findByRole("textbox", { name: /^Message/ }),
    ).not.toHaveFocus();
  });

  it("says when joining from Schedule didn't work, and tries again", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    client.chat.follow.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { user } = await page({ course: "CMSC351", join: 1 });
    expect(
      await screen.findByText("We couldn't join CMSC351 chat."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(client.chat.follow).toHaveBeenCalledTimes(2));
  });

  it("says when Undo couldn't put a chat you left back", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    joinedRoom({ following: true });
    const { user } = await page({ course: "CMSC351", room: "everyone" });
    await screen.findByRole("textbox", { name: /^Message/ });
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Leave CMSC351 chat" }),
    );
    client.chat.follow.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(
      await screen.findByText("We couldn't put CMSC351 chat back."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(client.chat.follow).toHaveBeenCalledTimes(2));
  });

  it("lets you write in a course you joined on another device", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    joinedRoom({ following: true });
    await page({ course: "CMSC351", room: "everyone" });
    expect(
      await screen.findByRole("textbox", { name: /^Message/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    expect(client.chat.follow).not.toHaveBeenCalled();
    expect(useChatHome.getState().follows).toEqual({
      [fixtureTermId]: ["CMSC351"],
    });
  });

  it("drops a course you left on another device, once the server says so", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    useChatHome.setState({
      follows: { [fixtureTermId]: ["CMSC330", "CMSC351"] },
    });
    joinedRoom({ following: false });
    await page({ course: "CMSC351", room: "everyone" });
    expect(await screen.findByRole("button", { name: "Join" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: /^Message/ })).toBeNull();
    // The one you didn't open keeps its place until its own answer.
    expect(useChatHome.getState().follows).toEqual({
      [fixtureTermId]: ["CMSC330"],
    });
    expect(client.chat.unfollow).not.toHaveBeenCalled();
  });

  it("keeps a join while the server's catalog doesn't have the course", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    useChatHome.setState({ follows: { [fixtureTermId]: ["CMSC351"] } });
    const joins = joinedRoom({ following: false }).mockResolvedValue({
      status: "not-found",
    });
    await page({ course: "CMSC351", room: "everyone" });
    await waitFor(() => expect(joins).toHaveBeenCalled());
    await answersHeard();
    expect(useChatHome.getState().follows).toEqual({
      [fixtureTermId]: ["CMSC351"],
    });
  });

  it("keeps a join the server hasn't heard of yet", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 0,
      more: false,
      docs: [],
    });
    // The room's answers say you haven't joined, before and during it.
    const joins = joinedRoom({ following: false });
    let join = () => {};
    client.chat.follow.mockReturnValue(
      new Promise((resolve) => {
        join = () => resolve({ status: "ok" });
      }),
    );
    const { user } = await page({ course: "CMSC351", room: "everyone" });
    await user.click(await screen.findByRole("button", { name: "Join" }));
    await waitFor(() => expect(client.chat.follow).toHaveBeenCalled());
    const joined = { [fixtureTermId]: ["CMSC351"] };
    await answersHeard();
    await act(async () => {
      await chatQueryClient()?.invalidateQueries({ queryKey: chatKeys.joins });
    });
    await answersHeard();
    expect(joins).toHaveBeenCalledTimes(2);
    expect(useChatHome.getState().follows).toEqual(joined);
    joinedRoom({ following: true });
    await act(async () => join());
    await waitFor(() => expect(joins).toHaveBeenCalledTimes(3));
    await answersHeard();
    expect(useChatHome.getState().follows).toEqual(joined);
    expect(
      await screen.findByRole("textbox", { name: /^Message/ }),
    ).toBeVisible();
  });

  it("keeps no join for a class your main schedule already has", async () => {
    quietSockets();
    signedIn();
    fakeClient();
    // Its course room lists you, as everyone whose main plan has it.
    const joins = joinedRoom({ following: false });
    await page({ course: "CMSC351", room: "everyone" });
    expect(
      await screen.findByRole("textbox", { name: /^Message/ }),
    ).toBeInTheDocument();
    await waitFor(() => expect(joins).toHaveBeenCalled());
    await act(async () => {
      await Promise.all(joins.mock.results.map((r) => r.value));
    });
    expect(useChatHome.getState().follows[fixtureTermId] ?? []).toEqual([]);
  });

  it("lets you write in a section's room your drafts give you, without joining the course", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient();
    const plan = (
      order: number,
      id: string,
      courses: ReturnType<typeof aPlanCourse>[],
    ) => ({
      kind: "plan" as const,
      id,
      rev: 1,
      updatedAt: FIXTURE_NOW,
      body: aPlan({ id, order, courses }),
    });
    client.sync.pull.mockResolvedValue({
      status: "ok",
      cursor: 1,
      more: false,
      docs: [
        // The first is main.
        plan(0, "plan_main", []),
        plan(1, "plan_draft", [
          aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" }),
        ]),
      ],
    });
    joinedRoom({ following: false });
    await page({ course: "CMSC351", room: "0101" });
    expect(
      await screen.findByRole("textbox", { name: /^Message/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Join this room" })).toBeNull();
  });
});

describe("ChatPage, a message you haven't sent", () => {
  const field = () => screen.findByRole("textbox", { name: /^Message/ });
  const EVERYONE: ChatView = { course: "CMSC351", room: "everyone" };
  const SECTION: ChatView = { course: "CMSC351", room: "0101" };

  beforeEach(() => {
    quietSockets();
    signedIn();
    fakeClient();
    joinedRoom({ following: true });
  });

  it("is there when you come back to its room, and in no other room", async () => {
    const { open, user } = await page(EVERYONE);
    await user.type(await field(), "anyone get 3b?");
    open(SECTION);
    await screen.findByRole("region", { name: "CMSC351 · Section 0101" });
    expect(await field()).toHaveValue("");
    // The room's row has it, so you can find your way back to it.
    expect(screen.getByText("Draft:").parentElement).toHaveTextContent(
      "Draft: anyone get 3b?",
    );
    await user.type(await field(), "quiz friday?");
    open(EVERYONE);
    await screen.findByRole("region", { name: "CMSC351 · Everyone" });
    expect(await field()).toHaveValue("anyone get 3b?");
    // Nothing of it reaches this browser's storage.
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(
      /anyone get 3b/,
    );
  });

  it("is there after the list on a phone", async () => {
    onAPhone();
    const { open, user } = await page(EVERYONE);
    await user.type(await field(), "anyone get 3b?");
    open({});
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: /^Message/ })).toBeNull(),
    );
    open(EVERYONE);
    expect(await field()).toHaveValue("anyone get 3b?");
  });

  it("goes when it's sent", async () => {
    const { open, user } = await page(EVERYONE);
    await user.type(await field(), "anyone get 3b?{Enter}");
    expect(await field()).toHaveValue("");
    open(SECTION);
    await screen.findByRole("region", { name: "CMSC351 · Section 0101" });
    open(EVERYONE);
    await screen.findByRole("region", { name: "CMSC351 · Everyone" });
    expect(await field()).toHaveValue("");
  });

  it("answers nothing once the message it answered is gone, and keeps its words", async () => {
    const up = aChatMessage({ id: "message02", createdAt: FIXTURE_NOW });
    const rooms = servedSockets([up]);
    const { open, user } = await page(EVERYONE);
    fireEvent.contextMenu(await screen.findByText(up.text));
    await user.click(await screen.findByRole("menuitem", { name: "Reply" }));
    await user.type(
      await screen.findByRole("textbox", { name: /^Reply to/ }),
      "same here",
    );
    const leave = async () => {
      open(SECTION);
      await screen.findByRole("region", { name: "CMSC351 · Section 0101" });
      open(EVERYONE);
      await screen.findByRole("region", { name: "CMSC351 · Everyone" });
    };
    // Still there: so is the reply.
    await leave();
    await screen.findByText(up.text);
    expect(screen.getByTestId("replying-to")).toBeVisible();
    // Taken down while you're in another room.
    open(SECTION);
    await screen.findByRole("region", { name: "CMSC351 · Section 0101" });
    rooms.serve({ type: "deleted", room: up.room, id: up.id });
    open(EVERYONE);
    await screen.findByRole("region", { name: "CMSC351 · Everyone" });
    await waitFor(() => expect(screen.queryByTestId("replying-to")).toBeNull());
    expect(await field()).toHaveValue("same here");
  });

  it("goes when you sign out, for you and whoever signs in next", async () => {
    const { user } = await page(EVERYONE);
    await user.type(await field(), "anyone get 3b?");
    act(() => useAccount.setState({ status: "signed-out", user: null }));
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: /^Message/ })).toBeNull(),
    );
    act(() => signedIn());
    expect(await field()).toHaveValue("");
  });

  it("puts words that never left back in the field", async () => {
    const up = aChatMessage({ id: "message02", createdAt: FIXTURE_NOW });
    const rooms = servedSockets([up]);
    const { user } = await page(EVERYONE);
    await screen.findByText(up.text);
    rooms.drop();
    await user.type(await field(), "anyone get 3b?{Enter}");
    expect(await field()).toHaveValue("");
    // Another product: the course's socket closes with the message still here.
    cleanup();
    await page(EVERYONE);
    expect(await field()).toHaveValue("anyone get 3b?");
  });
});

describe("ChatPage, a link's message", () => {
  const everyone = { course: "CMSC351", room: "everyone" };
  const up = aChatMessage({ id: "message02", createdAt: FIXTURE_NOW });
  const linked = { ...everyone, message: up.id };

  it("jumps once for each time the link's opened, never on coming back to the room", async () => {
    signedIn();
    fakeClient();
    servedSockets([up]);
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    const { go, open } = await page(linked);
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
    expect(go).toHaveBeenCalledWith(
      { room: courseRoomId(fixtureTermId, "CMSC351") },
      { replace: true },
    );
    open(everyone);
    open({ course: "CMSC351", room: "0101" });
    await screen.findByRole("region", { name: "CMSC351 · Section 0101" });
    open(everyone);
    await screen.findByText(up.text);
    expect(scrolled).toHaveBeenCalledTimes(1);
    open(linked);
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(2));
  });

  it("leaves you where you went when you left before it was found", async () => {
    onAPhone();
    signedIn();
    fakeClient();
    servedSockets([up], { more: true });
    const { go, open } = await page({ ...everyone, message: "message01" });
    await screen.findByText(up.text);
    go.mockClear();
    open({});
    await waitFor(() => expect(screen.queryByText(up.text)).toBeNull());
    await act(async () => undefined);
    expect(go).not.toHaveBeenCalled();
    expect(screen.queryByText("Couldn't find that message")).toBeNull();
  });
});

/** Every query's answer is in, and has reached the page. */
async function answersHeard() {
  await waitFor(() => expect(chatQueryClient()?.isFetching()).toBe(0));
  await act(() => new Promise<void>((done) => notifyManager.schedule(done)));
}

/** The open room's joins have you in them. */
function joinedRoom({ following }: { following: boolean }) {
  return vi.spyOn(chatApi, "joins").mockResolvedValue({
    status: "ok",
    following,
    joins: [{ author: aChatAuthor({ directoryId: USER.id }), at: FIXTURE_NOW }],
  });
}

describe("ChatPage, live", () => {
  const everyone = courseRoomId(fixtureTermId, "CMSC351");
  const alex = aChatAuthor({ directoryId: "alexk", name: "Alex Kim" });
  const rows = (everyoneSeq: number): ChatUnreadRoom[] => [
    {
      room: section0101,
      courseCode: "CMSC351",
      lastSeq: 5,
      unread: 0,
      lastMessageAt: FIXTURE_NOW,
      muted: false,
    },
    {
      room: everyone,
      courseCode: "CMSC351",
      lastSeq: everyoneSeq,
      unread: 0,
      lastMessageAt: FIXTURE_NOW,
      muted: false,
    },
  ];
  const newest: ChatLatestMessage[] = [
    {
      id: "msg_latest_01",
      room: everyone,
      author: alex,
      text: "anyone get 3b?",
      deleted: false,
      createdAt: FIXTURE_NOW,
    },
  ];
  const row = (id: string) =>
    document.querySelector(`[data-room-row="${id}"]`) as HTMLElement;

  it("moves a room's line and unread mark as its socket hears a message, without asking the server", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient(rows(2), newest);
    // Section 0101 is open; the course's room for everyone isn't.
    await page({ course: "CMSC351", room: "0101" });
    const list = await screen.findByRole("list", { name: "Your classes" });
    expect(await within(list).findByText("Alex: anyone get 3b?")).toBeVisible();
    expect(row(everyone).querySelector("[data-unread-mark]")).toBeNull();
    const asked = {
      unread: client.chat.unread.mock.calls.length,
      latest: client.chat.latest.mock.calls.length,
    };

    act(() =>
      listLive.message(
        aChatMessage({
          id: "msg_live_0001",
          room: everyone,
          author: alex,
          text: "exam moved to Thursday",
          createdAt: "2027-02-01T15:00:00.000Z",
        }),
        true,
        USER.id,
      ),
    );
    await waitFor(() =>
      expect(row(everyone)).toHaveTextContent("Alex: exam moved to Thursday"),
    );
    expect(row(everyone).querySelector("[data-unread-mark]")).not.toBeNull();
    // The tab's title names the open room's course and counts it too.
    expect(document.title).toBe("(1) CMSC351 chat · Terpsicle");
    expect(client.chat.unread).toHaveBeenCalledTimes(asked.unread);
    expect(client.chat.latest).toHaveBeenCalledTimes(asked.latest);
  });

  it("goes between classes on the sockets it has, and loads a room once", async () => {
    const other = courseRoomId(fixtureTermId, "CMSC330");
    const served = servedSockets([
      aChatMessage({ room: everyone, author: alex, text: "in 351" }),
      aChatMessage({
        id: "msg_other_01",
        room: other,
        author: alex,
        text: "in 330",
      }),
    ]);
    joinedRoom({ following: true });
    signedIn();
    useChatHome.setState({ follows: { [fixtureTermId]: ["CMSC330"] } });
    fakeClient(rows(2), newest);
    const { open } = await page({ course: "CMSC351", room: "everyone" });
    expect(await screen.findByText("in 351")).toBeVisible();
    await screen.findByRole("list", { name: "Your classes" });
    await waitFor(() => expect(served.sockets()).toBe(2));
    open({ course: "CMSC330", room: "everyone" });
    expect(await screen.findByText("in 330")).toBeVisible();
    served.serve({
      type: "message",
      message: aChatMessage({
        id: "msg_while_away",
        room: everyone,
        author: alex,
        text: "while you were away",
        createdAt: "2027-02-01T15:00:00.000Z",
      }),
      fresh: true,
    });
    const asked = served.histories();
    // Back in the first: all of it at once, with what came meanwhile as new.
    open({ course: "CMSC351", room: "everyone" });
    const log = screen.getByRole("log", { name: "Messages" });
    expect(within(log).getByText("in 351")).toBeVisible();
    expect(within(log).getByText("while you were away")).toBeVisible();
    expect(within(log).getByText("New messages")).toBeVisible();
    expect(served.histories()).toBe(asked);
    expect(served.sockets()).toBe(2);
  });

  it("counts what lands in the open room while you're on another tab", async () => {
    const served = servedSockets([]);
    joinedRoom({ following: true });
    signedIn();
    fakeClient(rows(0), newest);
    const shown = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("visible");
    await page({ course: "CMSC351", room: "everyone" });
    await waitFor(() => expect(served.looks()).toEqual([everyone]));
    const unread = () =>
      chatQueryClient()
        ?.getQueryData(chatUnreadQuery(fixtureTermId).queryKey)
        ?.find((r) => r.room === everyone)?.unread;
    const land = (id: string) =>
      served.serve({
        type: "message",
        message: aChatMessage({ id, room: everyone, author: alex, text: id }),
        fresh: true,
      });
    land("msg_seen_0001");
    expect(unread()).toBe(0);
    shown.mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    land("msg_away_0001");
    expect(unread()).toBe(1);
    await waitFor(() =>
      expect(document.title).toBe("(1) CMSC351 chat · Terpsicle"),
    );
  });

  it("says it's being looked at only for the room on screen, while the tab shows", async () => {
    const other = courseRoomId(fixtureTermId, "CMSC330");
    const served = servedSockets([]);
    joinedRoom({ following: true });
    signedIn();
    useChatHome.setState({ follows: { [fixtureTermId]: ["CMSC330"] } });
    fakeClient(rows(2), newest);
    const shown = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("visible");
    const { open, leave } = await page({ course: "CMSC351", room: "everyone" });
    // Both classes' sockets are open; one room is on screen.
    await waitFor(() => expect(served.sockets()).toBe(2));
    await waitFor(() => expect(served.looks()).toEqual([everyone]));
    const turn = (to: DocumentVisibilityState) => {
      shown.mockReturnValue(to);
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
    };
    turn("hidden");
    expect(served.looks()).toEqual([everyone, null]);
    turn("visible");
    expect(served.looks().slice(2)).toEqual([everyone]);
    open({ course: "CMSC330", room: "everyone" });
    await waitFor(() => expect(served.looks().slice(3)).toEqual([null, other]));
    await leave();
    expect(served.looks().at(-1)).not.toBe(everyone);
  });

  it("keeps its list up when you come back to Chat, while what it read is still cached", async () => {
    quietSockets();
    signedIn();
    fakeClient(rows(2), newest);
    const { leave, back } = await page();
    expect(await screen.findByText("Alex: anyone get 3b?")).toBeVisible();
    const statuses: string[] = [];
    const stop = useChatHome.subscribe((s) => statuses.push(s.status));
    await leave();
    expect(screen.getByText("Another page")).toBeVisible();
    await back();
    expect(screen.getByText("Alex: anyone get 3b?")).toBeVisible();
    expect(statuses).not.toContain("loading");

    // Long enough away and the reads are gone: it loads, rather than say
    // you have no classes.
    await leave();
    chatQueryClient()?.removeQueries({ queryKey: ["chat"] });
    await back();
    expect(statuses).toContain("loading");
    expect(await screen.findByText("Alex: anyone get 3b?")).toBeVisible();
    stop();
  });

  it("says a room nobody has written in is empty without bars for messages", async () => {
    quietSockets();
    signedIn();
    // The counts have the course's room, not the section's.
    fakeClient(rows(2).slice(1), newest);
    await page({ course: "CMSC351", room: "0101" });
    const room = await screen.findByRole("region", {
      name: "CMSC351 · Section 0101",
    });
    expect(
      await within(room).findByRole("heading", {
        name: /first one here|Nobody's here yet/,
      }),
    ).toBeVisible();
    expect(
      within(room).queryByRole("status", { name: "Loading messages" }),
    ).toBeNull();
  });

  it("asks for a room's newest message again only when the counts say it moved and no socket said so", async () => {
    quietSockets();
    signedIn();
    const client = fakeClient(rows(2), newest);
    await page();
    const list = await screen.findByRole("list", { name: "Your classes" });
    expect(await within(list).findByText("Alex: anyone get 3b?")).toBeVisible();
    expect(client.chat.latest).toHaveBeenCalledTimes(1);
    const queries = chatQueryClient();
    if (!queries) throw new Error("Chat's page connects its query client");
    const poll = () =>
      act(() =>
        queries.refetchQueries({
          queryKey: chatUnreadQuery(fixtureTermId).queryKey,
        }),
      );

    // The course's socket is open: it would have said, so nothing's asked.
    act(() => listLive.status("CMSC351", true));
    client.chat.unread.mockResolvedValue({ rooms: rows(3) });
    await poll();
    expect(client.chat.latest).toHaveBeenCalledTimes(1);

    // Without it, the moved room's course is asked once.
    client.chat.latest.mockResolvedValue({
      latest: [{ ...newest[0], id: "msg_latest_02", text: "it's on ELMS" }],
    } as { latest: ChatLatestMessage[] });
    act(() => listLive.status("CMSC351", false));
    await waitFor(() => expect(client.chat.latest).toHaveBeenCalledTimes(2));
    expect(await within(list).findByText("Alex: it's on ELMS")).toBeVisible();
    await poll();
    expect(client.chat.latest).toHaveBeenCalledTimes(2);
  });
});

describe("ChatPage, a past term's rooms", () => {
  // June 1, 2027: Spring 2027's classes ended May 11, so its rooms turned
  // read-only on May 22 and are kept through July 20. Chat has moved on to
  // Fall 2027, where you have no classes yet.
  const fall2027 = aTerm({
    id: "202708",
    name: "Fall 2027",
    season: "fall",
    year: 2027,
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-06-01T16:00:00Z"));
    connectPublished(
      createMemoryDataSource({
        ...files,
        [TERMS_KEY]: aTermsFile({ terms: [fall2027, aTerm()] }),
        [calendarKey(fixtureTermId)]: aPublishedCalendar(),
        [manifestKey(fall2027.id)]: aManifest({
          termId: fall2027.id,
          departments: [
            aManifestDepartment({ code: "CMSC", hash: FIXTURE_HASH }),
          ],
        }),
        [deptChunkKey(fall2027.id, "CMSC", FIXTURE_HASH)]: aDeptChunk({
          termId: fall2027.id,
          courses: [cmsc351],
        }),
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ends Chat's list with the term just over, until its rooms are deleted", async () => {
    signedIn();
    fakeClient();
    const { go, user } = await page();
    const row = await screen.findByRole("button", {
      name: "Spring 2027 · read-only until Jul 20",
    });
    expect(useChatHome.getState().termId).toBe("202708");
    // The bar says Chat's term, and the list doesn't.
    expect(screen.getAllByText(/^Fall (2027|.27)$/)).toHaveLength(2);
    await user.click(row);
    expect(go).toHaveBeenCalledWith({ term: fixtureTermId });
  });

  it("offers no past term to someone who had no rooms in it", async () => {
    signedIn();
    const client = fakeClient();
    client.sync.pull.mockResolvedValue({
      status: "ok" as const,
      cursor: 1,
      more: false,
      docs: [],
    });
    await page();
    expect(await screen.findByText(/classes yet$/)).toBeVisible();
    await waitFor(() =>
      expect(client.chat.unread).toHaveBeenCalledWith(
        { termId: fixtureTermId },
        expect.anything(),
      ),
    );
    expect(
      screen.queryByRole("button", { name: /read-only until/ }),
    ).not.toBeInTheDocument();
  });

  it("opens a link naming the term to read its rooms, and keeps the term in every move", async () => {
    signedIn();
    fakeClient();
    quietSockets();
    const { go, user } = await page({ term: fixtureTermId });
    const list = await screen.findByRole("navigation", { name: "Rooms" });
    expect(
      await within(list).findByRole("heading", { name: "Spring 2027" }),
    ).toBeVisible();
    // Said once: the list's title names the term, so the bar doesn't.
    expect(screen.getAllByText(/^Spring (2027|.27)$/)).toHaveLength(1);
    // Nothing there changes your rooms: no "Rooms from", no finding courses.
    expect(
      within(list).queryByRole("button", { name: "Find a course" }),
    ).not.toBeInTheDocument();
    expect(useChatHome.getState().reading?.termId).toBe(fixtureTermId);
    await user.click(
      await within(list).findByRole("button", { name: "Section 0101" }),
    );
    expect(go).toHaveBeenLastCalledWith({
      course: "CMSC351",
      room: section0101,
      term: fixtureTermId,
    });
  });

  // A desktop always has a room open beside the list, so with classes in
  // both terms the page picks one itself, of the term being gone to.
  it("goes to a past term and back when you have classes in both", async () => {
    signedIn();
    const client = fakeClient();
    const plan = (id: string, termId: string) => ({
      kind: "plan" as const,
      id,
      rev: 1,
      updatedAt: FIXTURE_NOW,
      body: aPlan({
        id,
        termId,
        courses: [aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" })],
      }),
    });
    client.sync.pull.mockResolvedValue({
      status: "ok" as const,
      cursor: 2,
      more: false,
      docs: [
        plan("plan_fixture_a", fixtureTermId),
        plan("plan_fixture_b", fall2027.id),
      ],
    });
    quietSockets();
    const { go, open, user } = await page();
    const at: ChatView[] = [];
    go.mockImplementation((next: ChatTarget) => {
      at.push(targetLocation(next));
      open(targetLocation(next));
    });
    const row = await screen.findByRole("button", {
      name: "Spring 2027 · read-only until Jul 20",
    });
    // `/chat` has opened a room of Chat's own term, as it does.
    await waitFor(() => expect(at.at(-1)?.course).toBe("CMSC351"));
    at.length = 0;
    await user.click(row);
    const list = screen.getByRole("navigation", { name: "Rooms" });
    expect(
      await within(list).findByRole("heading", { name: "Spring 2027" }),
    ).toBeVisible();
    await waitFor(() => expect(at.at(-1)?.course).toBe("CMSC351"));
    // Each step names the term: nothing went by way of Chat's own.
    expect(at.every((view) => view.term === fixtureTermId)).toBe(true);

    // "Your classes", which is `/chat`: back to Chat's own term, to stay.
    at.length = 0;
    open({});
    expect(
      await within(list).findByRole("heading", { name: "Your classes" }),
    ).toBeVisible();
    await waitFor(() => expect(at.at(-1)?.course).toBe("CMSC351"));
    expect(at.every((view) => view.term === undefined)).toBe(true);
    expect(useChatHome.getState().reading).toBeNull();
  });

  it("asks once for a past term that won't load, says so, and tries again when you do", async () => {
    signedIn();
    const client = fakeClient();
    const { open, user } = await page();
    await screen.findByRole("button", {
      name: "Spring 2027 · read-only until Jul 20",
    });
    client.chat.unread.mockClear();
    client.chat.unread.mockRejectedValue(new TypeError("Failed to fetch"));
    open({ term: fixtureTermId });
    const [again] = await screen.findAllByRole(
      "button",
      { name: "Try again" },
      { timeout: 10_000 },
    );
    if (!again) throw new Error("expected a way to try again");
    const asked = client.chat.unread.mock.calls.length;
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(client.chat.unread).toHaveBeenCalledTimes(asked);
    client.chat.unread.mockResolvedValue({ rooms: [] });
    await user.click(again);
    await waitFor(() =>
      expect(useChatHome.getState().reading?.termId).toBe(fixtureTermId),
    );
  });

  it("shows a past term's room read-only, saying until when, with nothing to join", async () => {
    signedIn();
    fakeClient();
    servedSockets([]);
    await page({ course: "CMSC351", room: "everyone", term: fixtureTermId });
    expect(
      await screen.findByText(
        "This term's over. The rooms stay readable until Jul 20.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Join" }),
    ).not.toBeInTheDocument();
  });
});
