import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { AccountCluster } from "~/components/account-cluster";
import { SIGN_IN_PITCH } from "~/core/auth";
import type { MeResult, MeUser } from "~/core/schema";
import { fakeSeatWatchesClient } from "~/features/alerts/testing";
import { useOldSettingsLink } from "~/features/settings/old-settings-link";
import { SettingsPage } from "~/features/settings/settings-page";
import { AppFrame } from "~/features/site/app-frame";
import { YourDataPage } from "~/features/your-data/your-data-page";
import { aSeatWatch } from "~/fixtures";
import { expectPrivateClicks } from "~/lib/analytics-test-utils";
import { api } from "~/server/fns/api";
import { setSeatWatchesApi } from "~/state/query/seat-watches";
import { createTestQueryClient } from "~/state/query/testing";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import {
  AccountBoot,
  KEPT_ACCOUNT_DETAIL,
  KEPT_ACCOUNT_NOTE,
} from "./account-boot";
import { AccountButton, preloadAccountMenu } from "./account-button";
import {
  type AccountClient,
  FLAGS_OFF,
  type SignOutHooks,
  setAccountClient,
  setAccountQueryClient,
  setSignOutHooks,
  useAccount,
} from "./account-store";
import { initials } from "./avatar";
import { meKey } from "./me-query";
import { AccountSettingsPage, GOOGLE_PROFILE_URL } from "./settings-account";
import { SignInPage } from "./signin-page";
import { TestSignInPage } from "./test-sign-in-page";

const USER: MeUser = {
  id: "testudo",
  name: "Testudo Terrapin",
  email: "testudo@terpmail.umd.edu",
  isAdmin: false,
  createdAt: "2026-10-01T15:00:00.000Z",
};

const flags = (on: { signIn: boolean; authTestMode?: boolean }) => ({
  ...FLAGS_OFF,
  ...on,
});

const signedIn = (user: MeUser = USER): MeResult => ({
  status: "signed-in",
  flags: flags({ signIn: true }),
  user,
  pushPublicKey: null,
});

function fakeClient(me: MeResult) {
  const client = {
    me: vi.fn(async () => me),
    auth: {
      signOut: vi.fn(async () => ({ status: "signed-out" as const })),
      testSignIn: vi.fn(),
    },
    account: {
      delete: vi.fn(async () => ({
        status: "deleting" as const,
        deleteAfter: "2026-10-08T15:00:00.000Z",
      })),
    },
  };
  setAccountClient(client as unknown as AccountClient);
  return client;
}

const wrap = (node: ReactNode) =>
  render(
    <TooltipProvider delayDuration={0}>
      {node}
      <Toaster />
    </TooltipProvider>,
  );

/** A page in a router at `path`, as the app renders it: the family bar needs one. */
async function inRouter(Page: () => ReactNode, path: string) {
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
    path,
    component: Page,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const rendered = wrap(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1 });
  return rendered;
}

/** /settings, as the app renders it: in the site's frame, under its top bar. */
async function settings() {
  await inRouter(() => <SettingsPage />, "/settings");
  await screen.findByRole("heading", { name: "Settings", level: 1 });
}

/** /settings/account, its own page beside the list. */
async function account() {
  await inRouter(() => <AccountSettingsPage />, "/settings/account");
  await screen.findByRole("heading", { name: "Account", level: 1 });
}

/** /settings/your-data, with Delete account. */
async function yourData() {
  await inRouter(() => <YourDataPage />, "/settings/your-data");
  await screen.findByRole("heading", { name: "Your data", level: 1 });
}

/** The list's rows: each section's name, and where its link goes. */
function sectionRows(): [string, string | null][] {
  const list = screen.getByRole("navigation", { name: "Settings" });
  return within(list)
    .getAllByRole("link")
    .map((a) => [
      a.querySelector("[data-section-title]")?.textContent ?? "",
      a.getAttribute("href"),
    ]);
}

/**
 * The family bar. Testing Library also counts the page header's `<header>`
 * as a banner; browsers don't, inside `main`.
 */
const familyBar = () => screen.getAllByRole("banner")[0] as HTMLElement;

/** The products, in the top bar (~/components/product-tabs). */
const productsNav = () =>
  within(familyBar()).getByRole("navigation", { name: "Products" });

async function loaded(me: MeResult) {
  const client = fakeClient(me);
  await useAccount.getState().load();
  return client;
}

let hooks: {
  beforeSignOut: ReturnType<typeof vi.fn<SignOutHooks["beforeSignOut"]>>;
  afterSignOut: ReturnType<typeof vi.fn<SignOutHooks["afterSignOut"]>>;
};

/** Plan sync's sign-out steps, recorded (~/features/sync/sign-out). */
function fakeHooks() {
  hooks = {
    beforeSignOut: vi.fn<SignOutHooks["beforeSignOut"]>(async () => {}),
    afterSignOut: vi.fn<SignOutHooks["afterSignOut"]>(async () => {}),
  };
  setSignOutHooks(async () => hooks);
}

/** What ~/features/sync/sign-out throws when the account lacks changes. */
class UnsavedChangesError extends Error {
  override name = "UnsavedChangesError";
}

// The menus' rows load once a page is up, before anyone opens one: how long
// that takes isn't what these tests are about.
beforeAll(preloadAccountMenu);

beforeEach(() => {
  useAccount.setState({
    status: "loading",
    lastKnown: null,
    flags: FLAGS_OFF,
    user: null,
    deleteAfter: null,
  });
  // Each test is a new page: its own answer to /api/me.
  setAccountQueryClient(createTestQueryClient());
  fakeHooks();
  localStorage.clear();
});
afterEach(() => {
  setAccountClient(api);
  setSeatWatchesApi(null);
});

describe("the top bar's account button", () => {
  it("keeps the account name off click events", async () => {
    await loaded(signedIn({ ...USER, name: "Jane Doe" }));
    wrap(<AccountButton />);
    expectPrivateClicks(
      screen.getByRole("button", { name: /^Account: Jane Doe/ }),
      "Jane Doe",
    );
  });

  it("holds its place while loading, then More alone where signing in is off", async () => {
    wrap(<AccountButton />);
    // Nobody knows yet: the control's box, quiet, and nothing to press.
    expect(screen.getByTestId("account-placeholder")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: false }),
    });
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  // The button's words say it (docs/RULES.md §7); the page it opens says
  // what signing in adds where you came from.
  it("tells you on the way in from Todo that you'll need your ELMS calendar link", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true }),
    });
    await inRouter(
      () => <SignInPage error={undefined} returnTo="/todo?view=week" />,
      "/signin",
    );
    expect(
      screen.getByText(
        "Sign in, then paste your ELMS calendar link to see every deadline in one list.",
      ),
    ).toBeInTheDocument();
  });

  it("goes nowhere on the sign-in page itself, and Tab passes it by", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true }),
    });
    const user = userEvent.setup();
    wrap(<AccountButton signInPage />);
    const here = screen.getByRole("link", { name: "Sign in" });
    expect(here).toHaveAttribute("aria-current", "page");
    expect(here).not.toHaveAttribute("href");
    await user.tab();
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
  });

  it("invites signing in with an outline Sign in, to /signin and back to this page", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true }),
    });
    window.history.replaceState(null, "", "/schedule?plan=abc");
    const user = userEvent.setup();
    wrap(<AccountButton />);
    const link = screen.getByRole("link", { name: "Sign in" });
    // An outline, never filled (docs/PRODUCT-MODEL.md §2.5).
    expect(link).not.toHaveClass("bg-primary");
    expect(link).toHaveClass("border");
    // jsdom can't navigate: keep the click on the page.
    window.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
      capture: true,
    });
    fireEvent.click(link);
    expect(link).toHaveAttribute(
      "href",
      "/signin?return=%2Fschedule%3Fplan%3Dabc",
    );
    // ⋯ beside it holds the rest: Settings, the theme, About.
    await user.click(screen.getByRole("button", { name: "More" }));
    const menu = await screen.findByRole("menu");
    // The rows' code loads as the menu opens.
    expect(
      await within(menu).findByRole("menuitemradio", { name: "Dark" }),
    ).toBeInTheDocument();
    // Signing in asks nobody to agree to anything (docs/decisions.md,
    // "Privacy and terms: plain words, nothing to accept"); both pages are
    // at the menu's foot.
    expect(within(menu).queryByText(/agree/i)).toBeNull();
    expect(
      within(menu).getByRole("menuitem", { name: "Privacy" }),
    ).toHaveAttribute("href", "/privacy");
    expect(
      within(menu).getByRole("menuitem", { name: "Terms of use" }),
    ).toHaveAttribute("href", "/terms");
    // Settings works signed out (your data, in this browser), and About is
    // here at every desktop width, not only below 1100px.
    expect(
      within(menu).getByRole("menuitem", { name: "Settings" }),
    ).toHaveAttribute("href", "/settings");
    expect(
      within(menu).getByRole("menuitem", { name: "About Terpsicle" }),
    ).toHaveAttribute("href", "/?stay");
  });

  it("stands in a More menu where sign-in is off, with everything the account menu would hold", async () => {
    await loaded({ status: "signed-out", flags: flags({ signIn: false }) });
    const user = userEvent.setup();
    // A phone's bar (crowded): no room for Feedback's and Support's buttons.
    wrap(
      <AccountCluster
        feedback="schedule"
        pathname="/home"
        compact={false}
        crowded
        tabbed
      />,
    );
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "More" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getByRole("menuitemradio", { name: "Dark" }),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: "Settings" }),
    ).toHaveAttribute("href", "/settings");
    expect(
      within(menu).getByRole("menuitem", { name: "Send feedback" }),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: /coffee/i }),
    ).toBeInTheDocument();
    for (const [name, href] of [
      ["About Terpsicle", "/?stay"],
      ["Use with AI agents", "/agents"],
      ["Privacy", "/privacy"],
      ["Terms of use", "/terms"],
    ] as const)
      expect(within(menu).getByRole("menuitem", { name })).toHaveAttribute(
        "href",
        href,
      );
  });

  it("opens a menu with the name, email, Settings and Sign out", async () => {
    const client = await loaded(signedIn());
    const user = userEvent.setup();
    wrap(<AccountButton />);
    await user.click(
      screen.getByRole("button", { name: "Account: Testudo Terrapin" }),
    );
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Testudo Terrapin")).toBeInTheDocument();
    expect(
      within(menu).getByText("testudo@terpmail.umd.edu"),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: "Settings" }),
    ).toHaveAttribute("href", "/settings");
    expect(within(menu).queryByRole("menuitem", { name: "Admin" })).toBeNull();
    // Every row has words (docs/RULES.md §7).
    expect(menu.querySelector("[data-tooltip]")).toBeNull();
    expect(
      within(menu).getByRole("menuitem", { name: "Privacy" }),
    ).toHaveAttribute("href", "/privacy");
    expect(
      within(menu).getByRole("menuitem", { name: "Terms of use" }),
    ).toHaveAttribute("href", "/terms");
    await user.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    expect(client.auth.signOut).toHaveBeenCalledWith({ removeLocal: false });
    expect(
      await screen.findByRole("link", { name: "Sign in" }),
    ).toBeInTheDocument();
    // Plans stay; sync forgets this account's state, now and at next start.
    expect(hooks.beforeSignOut).not.toHaveBeenCalled();
    expect(hooks.afterSignOut).toHaveBeenCalledWith({ removeLocal: false });
    expect(localStorage.getItem("terpsicle:sync-reset")).toBe("1");
  });

  it("signs out and removes plans, after the account has every change", async () => {
    const client = await loaded(signedIn());
    const user = userEvent.setup();
    wrap(<AccountButton />);
    await user.click(
      screen.getByRole("button", { name: "Account: Testudo Terrapin" }),
    );
    const item = await screen.findByRole("menuitem", {
      name: "Sign out and remove plans from this device",
    });
    await user.click(item);
    expect(hooks.beforeSignOut).toHaveBeenCalledWith({
      removeLocal: true,
      userId: "testudo",
    });
    expect(client.auth.signOut).toHaveBeenCalledWith({ removeLocal: true });
    expect(hooks.afterSignOut).toHaveBeenCalledWith({ removeLocal: true });
  });

  it("says it's signing out while it waits, and takes no second press", async () => {
    const client = await loaded(signedIn());
    let answer = () => {};
    client.auth.signOut.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ status: "signed-out" });
        }),
    );
    const user = userEvent.setup();
    wrap(<AccountButton />);
    await user.click(
      screen.getByRole("button", { name: "Account: Testudo Terrapin" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    const row = await screen.findByRole("menuitem", { name: "Signing out…" });
    await user.click(row);
    await user.click(
      screen.getByRole("menuitem", {
        name: "Sign out and remove plans from this device",
      }),
    );
    expect(client.auth.signOut).toHaveBeenCalledTimes(1);
    expect(hooks.beforeSignOut).not.toHaveBeenCalled();
    await act(async () => answer());
    expect(
      await screen.findByRole("link", { name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("keeps everything, signed in, when changes haven't reached the account", async () => {
    const client = await loaded(signedIn());
    hooks.beforeSignOut.mockRejectedValue(new UnsavedChangesError());
    const user = userEvent.setup();
    wrap(<AccountButton />);
    await user.click(
      screen.getByRole("button", { name: "Account: Testudo Terrapin" }),
    );
    await user.click(
      await screen.findByRole("menuitem", {
        name: "Sign out and remove plans from this device",
      }),
    );
    expect(
      await screen.findByText(
        "Your latest changes haven't reached your account yet, so nothing was removed. Try again once you're online.",
      ),
    ).toBeInTheDocument();
    expect(client.auth.signOut).not.toHaveBeenCalled();
    expect(hooks.afterSignOut).not.toHaveBeenCalled();
    expect(useAccount.getState().status).toBe("signed-in");
  });

  it("keeps the theme in one row of the menu: System, Light, Dark", async () => {
    await loaded(signedIn());
    const user = userEvent.setup();
    wrap(<AccountButton />);
    await user.click(
      screen.getByRole("button", { name: "Account: Testudo Terrapin" }),
    );
    const menu = await screen.findByRole("menu");
    const theme = within(menu).getByRole("group", { name: "Theme" });
    expect(
      within(theme)
        .getAllByRole("menuitemradio")
        .map((item) => item.textContent),
    ).toEqual(["System", "Light", "Dark"]);
    await user.click(
      within(theme).getByRole("menuitemradio", { name: "Dark" }),
    );
    // The menu stays open, so the change shows under it.
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(
      within(theme).getByRole("menuitemradio", { name: "Dark" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("says where your changes are, under your name", async () => {
    await loaded(signedIn());
    const user = userEvent.setup();
    wrap(<AccountButton />);
    await user.click(
      screen.getByRole("button", { name: "Account: Testudo Terrapin" }),
    );
    const menu = await screen.findByRole("menu");
    // Signed in with sync not started yet: never "saved" before the
    // account says so (~/core/sync/save-state).
    expect(
      within(menu).getByText("Saving to your account"),
    ).toBeInTheDocument();
  });

  it("draws Sign in on the sign-in page itself, as the page you're on", async () => {
    await loaded({ status: "signed-out", flags: flags({ signIn: true }) });
    wrap(<AccountButton signInPage />);
    // Drawn, never an unseen placeholder: what the first frame painted
    // stays, so the bar's end has no hole (review round 14).
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link.closest(".invisible")).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  it("draws what this browser last saw while /api/me answers, never Sign in first", async () => {
    // Signed in last time: the page opens on the avatar's place.
    await loaded(signedIn());
    let answer: (me: MeResult) => void = () => {};
    setAccountClient({
      ...api,
      me: vi.fn(
        () =>
          new Promise<MeResult>((resolve) => {
            answer = resolve;
          }),
      ),
    } as unknown as AccountClient);
    useAccount.setState({ status: "loading", user: null });
    const pending = useAccount.getState().load();
    expect(useAccount.getState().lastKnown).toBe("signed-in");
    wrap(<AccountButton />);
    expect(screen.getByTestId("account-placeholder")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
    await act(async () => {
      answer(signedIn());
      await pending;
    });
    expect(
      screen.getByRole("button", { name: /^Account: / }),
    ).toBeInTheDocument();
  });

  it("links admins to /admin", async () => {
    await loaded(signedIn({ ...USER, isAdmin: true }));
    const user = userEvent.setup();
    wrap(<AccountButton />);
    await user.click(screen.getByRole("button", { name: /^Account/ }));
    expect(
      await screen.findByRole("menuitem", { name: "Admin" }),
    ).toHaveAttribute("href", "/admin");
  });
});

describe("/settings", () => {
  it("lists each section as a link to its page, with where it stands", async () => {
    await loaded({
      ...signedIn(),
      flags: { ...flags({ signIn: true }), seatAlerts: true },
    });
    fakeSeatWatchesClient([
      aSeatWatch(),
      aSeatWatch({ sectionKey: "CMSC351-0201" }),
    ]);
    await settings();
    // In their groups: the account and its data, what Terpsicle sends you,
    // Schedule.
    expect(sectionRows()).toEqual([
      ["Account", "/settings/account"],
      ["Connected apps", "/settings/connected-apps"],
      ["Your data", "/settings/your-data"],
      ["Notifications", "/settings/notifications"],
      ["Seat alerts", "/settings/seat-alerts"],
      ["Travel times", "/settings/travel-times"],
    ]);
    for (const group of [
      "Account and data",
      "Reminders and alerts",
      "Schedule",
    ])
      expect(
        screen.getByRole("heading", { name: group, level: 2 }),
      ).toBeInTheDocument();
    // Who's signed in, under Account; how many watches, under Seat alerts.
    expect(
      screen.getByText("Testudo Terrapin · testudo@terpmail.umd.edu"),
    ).toBeInTheDocument();
    expect(await screen.findByText("Watching 2 sections")).toBeInTheDocument();
    expect(
      screen.getByText("Download it, add a file back, or delete your account"),
    ).toBeInTheDocument();
    // Each row's link is named for its section and described by its line.
    expect(
      screen.getByRole("link", { name: "Account" }),
    ).toHaveAccessibleDescription(
      "Testudo Terrapin · testudo@terpmail.umd.edu",
    );
    expect(
      screen.getByRole("link", { name: "Notifications" }),
    ).toHaveAccessibleDescription("Choose what Terpsicle sends you, and where");
  });

  it("draws every row while the account answers, for CSS to show last time's", async () => {
    useAccount.setState({ status: "loading", user: null });
    await settings();
    // The signed-in rows wait in place under the head script's marks
    // (~/lib/boot-hints), so the rows below them never drop.
    expect(sectionRows().map(([name]) => name)).toEqual([
      "Account",
      "Connected apps",
      "Your data",
      "Notifications",
      "Seat alerts",
      "Travel times",
    ]);
    const held = (name: string) =>
      screen
        .getByText(name, { selector: "[data-section-title]" })
        .closest("li");
    expect(held("Notifications")).toHaveClass("hidden");
    expect(held("Seat alerts")).toHaveClass("hidden");
    expect(held("Travel times")).not.toHaveClass("hidden");
  });

  it("leaves seat alerts out where they're off", async () => {
    await loaded(signedIn());
    await settings();
    expect(sectionRows().map(([name]) => name)).not.toContain("Seat alerts");
  });

  it("shows only the sections that need no account when signed out, Account with the pitch", async () => {
    await loaded({
      status: "signed-out",
      flags: { ...flags({ signIn: true }), seatAlerts: true },
    });
    await settings();
    expect(sectionRows()).toEqual([
      ["Account", "/settings/account"],
      ["Your data", "/settings/your-data"],
      ["Travel times", "/settings/travel-times"],
    ]);
    expect(screen.getByText(SIGN_IN_PITCH)).toBeInTheDocument();
    expect(
      screen.getByText("Download it, or add a file back"),
    ).toBeInTheDocument();
    // The list says it; the Account page has the way in.
    expect(
      screen.queryByRole("link", { name: /Sign in with Google/ }),
    ).toBeNull();
  });

  it("sends an old #watching link on to Seat alerts, in place of /settings", async () => {
    const root = createRootRoute({ component: () => <Outlet /> });
    const list = createRoute({
      getParentRoute: () => root,
      path: "/settings",
      component: function List() {
        return useOldSettingsLink() ? null : <p>The list</p>;
      },
    });
    const seatAlerts = createRoute({
      getParentRoute: () => root,
      path: "/settings/seat-alerts",
      component: () => <p>Seat alerts' page</p>,
    });
    const history = createMemoryHistory({
      initialEntries: ["/settings#watching"],
    });
    const router = createRouter({
      routeTree: root.addChildren([list, seatAlerts]),
      history,
    });
    render(<RouterProvider router={router} />);
    expect(await screen.findByText("Seat alerts' page")).toBeInTheDocument();
    expect(screen.queryByText("The list")).toBeNull();
    expect(router.state.location.pathname).toBe("/settings/seat-alerts");
    // Replaced: Back doesn't return to /settings#watching, to be sent on again.
    expect(history.length).toBe(1);
  });

  it("says the section on its page, with the one way back in the bar", async () => {
    await loaded(signedIn());
    await account();
    expect(
      screen.getByRole("heading", { name: "Account", level: 1 }),
    ).toBeInTheDocument();
    // The bar waits for the title to scroll away before it says the name.
    const crumb = familyBar().querySelector("[data-crumb]");
    expect(crumb).toHaveTextContent(/^Settings$/);
    const back = screen.getByRole("link", { name: "Settings" });
    expect(familyBar()).toContainElement(back);
    expect(back).toHaveAttribute("href", "/settings");
  });

  it("shows the Google profile read-only, with where to change it", async () => {
    await loaded(signedIn());
    await account();
    expect(screen.getByText("Testudo Terrapin")).toBeInTheDocument();
    expect(screen.getByText("testudo@terpmail.umd.edu")).toBeInTheDocument();
    expect(screen.getByText("testudo")).toBeInTheDocument();
    expect(
      screen.getByText(/Your name comes from your Google account/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Google Account/ }),
    ).toHaveAttribute("href", GOOGLE_PROFILE_URL);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("deletes without a dialog, in Your data, and offers Undo (signing back in)", async () => {
    const client = await loaded(signedIn());
    const user = userEvent.setup();
    await yourData();
    // Press twice (docs/decisions.md, "Press twice for big deletes"): the
    // first asks in place, the second deletes.
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    expect(client.account.delete).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Delete your account?" }),
    );
    expect(client.account.delete).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      await screen.findByText(/Your account will be deleted on .*October 8/),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Undo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Deleting your account on .*October 8$/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Undo signs you back in and keeps it."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Sign in with Google" }),
    ).toHaveAttribute(
      "href",
      "/api/auth/google?return=%2Fsettings%2Fyour-data",
    );
  });

  it("says quietly when signing in kept an account that was being deleted", async () => {
    fakeClient(signedIn());
    window.history.replaceState(null, "", "/settings?signed-in=kept");
    wrap(<AccountBoot />);
    expect(await screen.findByText(KEPT_ACCOUNT_NOTE)).toBeInTheDocument();
    expect(screen.getByText(KEPT_ACCOUNT_DETAIL)).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("says nothing extra after an ordinary sign-in", async () => {
    fakeClient(signedIn());
    window.history.replaceState(null, "", "/settings?signed-in=1");
    wrap(<AccountBoot />);
    await vi.waitFor(() => expect(window.location.search).toBe(""));
    expect(screen.queryByText(KEPT_ACCOUNT_NOTE)).toBeNull();
  });

  it("asks /api/me in the page's query client", async () => {
    const client = fakeClient(signedIn());
    const page = createTestQueryClient();
    render(
      <QueryClientProvider client={page}>
        <AccountBoot />
      </QueryClientProvider>,
    );
    await vi.waitFor(() =>
      expect(useAccount.getState().status).toBe("signed-in"),
    );
    expect(client.me).toHaveBeenCalledTimes(1);
    expect(page.getQueryData(meKey)).toEqual(signedIn());
  });

  it("signs out and removes plans from this device, with no dialog", async () => {
    const client = await loaded(signedIn());
    const user = userEvent.setup();
    await account();
    // What each leaves is on the page, not in a tooltip.
    expect(
      screen.getByText("Your schedules and plans stay on this device."),
    ).toBeVisible();
    expect(
      screen.getByText(/Your schedules and plans stay on your account\./),
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", {
        name: "Sign out and remove plans from this device",
      }),
    );
    expect(hooks.beforeSignOut).toHaveBeenCalledWith({
      removeLocal: true,
      userId: "testudo",
    });
    expect(client.auth.signOut).toHaveBeenCalledWith({ removeLocal: true });
    expect(
      await screen.findByText(
        "Your schedules and plans are removed from this browser. They're still on your account.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("never says the plans are gone when this device kept them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await loaded(signedIn());
    hooks.afterSignOut.mockRejectedValueOnce(new Error("DatabaseClosedError"));
    const user = userEvent.setup();
    await account();
    await user.click(
      screen.getByRole("button", {
        name: "Sign out and remove plans from this device",
      }),
    );
    expect(
      await screen.findByText(/couldn't be removed from this device/),
    ).toBeInTheDocument();
    expect(useAccount.getState().status).toBe("signed-out");
  });

  it("invites signing in on Account when signed out, back to it", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true }),
    });
    await account();
    // The pitch says what signing in adds, then the way in.
    expect(screen.getByText(SIGN_IN_PITCH)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^Sign in with Google$/ }),
    ).toHaveAttribute("href", "/api/auth/google?return=%2Fsettings%2Faccount");
  });

  it("sits in the site's frame: every product, and your account, one click away", async () => {
    await loaded(signedIn());
    await settings();
    const header = familyBar();
    const products = productsNav();
    expect(
      within(products).getByRole("link", { name: "Schedule" }),
    ).toHaveAttribute("href", "/schedule");
    // Nothing's the product you're on: Settings belongs to all of them.
    expect(
      within(products)
        .getAllByRole("link")
        .filter((a) => a.getAttribute("aria-current") === "page"),
    ).toEqual([]);
    // The same account menu as every page's bar.
    const user = userEvent.setup();
    await user.click(
      within(header).getByRole("button", { name: "Account: Testudo Terrapin" }),
    );
    expect(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Settings",
      }),
    ).toHaveAttribute("href", "/settings");
  });

  it("offers Sign in in the header when signed out, back to /settings", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true }),
    });
    await settings();
    const header = familyBar();
    expect(productsNav()).toBeInTheDocument();
    const link = within(header).getByRole("link", { name: "Sign in" });
    // jsdom can't navigate: keep the click on the page.
    window.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
      capture: true,
    });
    fireEvent.click(link);
    expect(link).toHaveAttribute("href", "/signin?return=%2Fsettings");
  });
});

describe("/signin", () => {
  it("says what went wrong, plainly, and offers another try", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true }),
    });
    await inRouter(
      () => <SignInPage error="personal-account" returnTo="/chat" />,
      "/signin",
    );
    expect(
      screen.getByText(
        "That's a personal Google account. Choose your @terpmail.umd.edu or @umd.edu account.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Sign in with Google" }),
    ).toHaveAttribute("href", "/api/auth/google?return=%2Fchat");
    expect(
      screen.getByRole("link", { name: "Back to Terpsicle" }),
    ).toHaveAttribute("href", "/chat");
  });

  it("never links back off the site", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true }),
    });
    await inRouter(
      () => <SignInPage error="expired" returnTo="https://evil.example" />,
      "/signin",
    );
    expect(
      screen.getByRole("link", { name: "Back to Terpsicle" }),
    ).toHaveAttribute("href", "/");
  });
});

describe("/auth/test", () => {
  it("lists the test people, and only in test mode", async () => {
    await loaded({
      status: "signed-out",
      flags: flags({ signIn: true, authTestMode: true }),
    });
    const { unmount } = await inRouter(
      () => <TestSignInPage returnTo="/settings" />,
      "/auth/test",
    );
    expect(
      screen
        .getAllByRole("button")
        .filter((b) => b.textContent?.startsWith("Sign in as"))
        .map((b) => b.textContent),
    ).toEqual([
      "Sign in as Test Student",
      "Sign in as Test Classmate",
      "Sign in as Test Admin",
    ]);
    unmount();

    await loaded({ status: "signed-out", flags: flags({ signIn: true }) });
    await inRouter(() => <TestSignInPage returnTo="/settings" />, "/auth/test");
    expect(
      screen.getByText("Test sign-in is only on test copies of Terpsicle."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sign in as/ })).toBeNull();
  });
});

describe("initials", () => {
  it("takes the first and last words", () => {
    expect(initials("Testudo Terrapin")).toBe("TT");
    expect(initials("Testudo T. Terrapin")).toBe("TT");
    expect(initials("testudo")).toBe("T");
    expect(initials("  ")).toBe("");
  });
});
