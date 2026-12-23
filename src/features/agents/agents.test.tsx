import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentGrant, ConsentView } from "~/core/schema/agents";
import { FLAGS_OFF, useAccount } from "~/features/auth/account-store";
import { aMeUser } from "~/fixtures";
import { agentsApi } from "~/server/fns/agents";
import { renderInRouter } from "~/ui/test-utils";
import { ConnectedAppsSection } from "./connected-apps";
import { ConsentPage, leave } from "./consent-page";

// The two screens of connected apps (docs/MCP.md, "Signing in"): the
// consent page an app sends someone to, and Settings' list with Disconnect.

function withQuery(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{node}</QueryClientProvider>;
}

const CONSENT: ConsentView = {
  clientName: "<b>Claude</b>",
  clientDomain: "claude.ai",
  redirectHost: "claude.ai",
  redirectIsLoopback: false,
  requested: ["read", "todo:write"],
};

beforeEach(() => {
  useAccount.setState({
    status: "signed-in",
    flags: { ...FLAGS_OFF, signIn: true },
    user: aMeUser({ name: "Test Student", email: "tstudent@terpmail.umd.edu" }),
    deleteAfter: null,
  });
});

afterEach(() => vi.restoreAllMocks());

describe("ConsentPage", () => {
  it("shows who's asking as plain text, the account, and the scopes asked for", async () => {
    vi.spyOn(agentsApi, "consent").mockResolvedValue({
      status: "ok",
      consent: CONSENT,
    });
    renderInRouter(
      withQuery(<ConsentPage handle={"h".repeat(20)} error={undefined} />),
    );
    expect(await screen.findByTestId("consent-client")).toHaveTextContent(
      "<b>Claude</b>",
    );
    expect(screen.getByText(/which Terpsicle checked/)).toBeVisible();
    expect(screen.getByText("Test Student")).toBeVisible();
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => [b.value, b.checked, b.disabled])).toEqual([
      ["read", true, true],
      ["plans:write", false, false],
      ["todo:write", true, false],
      ["alerts", false, false],
    ]);
    expect(screen.getByText(/never sees your grades/)).toBeVisible();
  });

  it("posts the choice and goes where the server says", async () => {
    vi.spyOn(agentsApi, "consent").mockResolvedValue({
      status: "ok",
      consent: CONSENT,
    });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({ location: "https://claude.ai/cb?code=x" }),
          ),
      );
    const assign = vi.spyOn(leave, "to").mockImplementation(() => {});
    const user = userEvent.setup();
    renderInRouter(
      withQuery(<ConsentPage handle={"h".repeat(20)} error={undefined} />),
    );
    await user.click(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://claude.ai/cb?code=x"),
    );
    const post = fetchMock.mock.calls.find((c) => c[0] === "/oauth/authorize");
    const body = post?.[1]?.body as URLSearchParams;
    expect(body.get("decision")).toBe("allow");
    expect(body.getAll("scope").sort()).toEqual(["read", "todo:write"]);
  });

  it("can be answered again when Back from the app shows it as it was left", async () => {
    vi.spyOn(agentsApi, "consent").mockResolvedValue({
      status: "ok",
      consent: CONSENT,
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ location: "https://claude.ai/cb?code=x" }),
        ),
    );
    vi.spyOn(leave, "to").mockImplementation(() => {});
    renderInRouter(
      withQuery(<ConsentPage handle={"h".repeat(20)} error={undefined} />),
    );
    const allow = await screen.findByRole("button", { name: "Allow" });
    await userEvent.setup().click(allow);
    await waitFor(() => expect(leave.to).toHaveBeenCalled());
    expect(allow).toBeDisabled();
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pageshow"), { persisted: true }),
      );
    });
    expect(allow).toBeEnabled();
  });

  it("lets the person allow more than an app asked for, from read alone", async () => {
    // Gemini's custom apps ask for no scope of ours and can't step up.
    vi.spyOn(agentsApi, "consent").mockResolvedValue({
      status: "ok",
      consent: { ...CONSENT, requested: ["read"] },
    });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({ location: "https://gemini.example/cb" }),
          ),
      );
    vi.spyOn(leave, "to").mockImplementation(() => {});
    const user = userEvent.setup();
    renderInRouter(
      withQuery(<ConsentPage handle={"h".repeat(20)} error={undefined} />),
    );
    await screen.findByTestId("consent-client");
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => [b.value, b.checked])).toEqual([
      ["read", true],
      ["plans:write", false],
      ["todo:write", false],
      ["alerts", false],
    ]);
    expect(screen.getByText(/Some apps can't ask again later/)).toBeVisible();
    await user.click(
      screen.getByRole("checkbox", { name: /Add, check off and delete/ }),
    );
    await user.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some((c) => c[0] === "/oauth/authorize"),
      ).toBe(true),
    );
    const post = fetchMock.mock.calls.find((c) => c[0] === "/oauth/authorize");
    const body = post?.[1]?.body as URLSearchParams;
    expect(body.getAll("scope").sort()).toEqual(["read", "todo:write"]);
  });

  it("says plainly when the request went stale", async () => {
    renderInRouter(
      withQuery(<ConsentPage handle={undefined} error="expired" />),
    );
    expect(await screen.findByText(/went stale/)).toBeVisible();
  });
});

describe("ConnectedAppsSection", () => {
  const grant: AgentGrant = {
    id: "grant1",
    clientName: "Claude",
    clientDomain: "claude.ai",
    redirectHost: "claude.ai",
    scopes: ["read", "alerts"],
    createdAt: "2026-12-05T12:00:00.000Z",
    lastUsedAt: "2026-12-07T12:00:00.000Z",
  };

  it("lists each app with what it may do, and disconnects one on a second press", async () => {
    vi.spyOn(agentsApi, "list").mockResolvedValue({ grants: [grant] });
    const off = vi
      .spyOn(agentsApi, "disconnect")
      .mockResolvedValue({ status: "ok" });
    const user = userEvent.setup();
    renderInRouter(withQuery(<ConnectedAppsSection />));
    expect(await screen.findByText("Claude")).toBeVisible();
    expect(
      screen.getByText(/claude\.ai · Read and Seat alerts · Last used Dec 7/),
    ).toBeVisible();
    // Only the app can ask again, so one stray press doesn't end it.
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(off).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect?" }));
    expect(off).toHaveBeenCalledWith("grant1");
    await waitFor(() => expect(screen.queryByText("Claude")).toBeNull());
  });

  it("says how to connect one when there are none", async () => {
    vi.spyOn(agentsApi, "list").mockResolvedValue({ grants: [] });
    renderInRouter(withQuery(<ConnectedAppsSection />));
    expect(await screen.findByText(/No apps can act for you/)).toBeVisible();
    expect(screen.getByText("terpsicle.com/mcp")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "How to connect an app" }),
    ).toHaveAttribute("href", "/agents");
  });
});
