// The ELMS link is a secret (docs/V3.md §5.1): it travels only in
// todo/connect's POST body, never in a URL, where Cloudflare's request logs
// (Workers observability records each request's URL) would keep it. The
// server side, that it never reads the link from a URL, is in
// src/server/todo/never-log.test.ts.
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { todoApi } from "~/server/fns/todo";
import { createTestQueryClient } from "~/state/query/testing";
import { TooltipProvider } from "~/ui/tooltip";
import { ConnectForm } from "./connect-form";

const LINK =
  "https://umd.instructure.com/feeds/calendars/user_GuardTestToken0123456789abcdef.ics";
const TOKEN = "GuardTestToken0123456789abcdef";

describe("the ELMS link's only way out of the browser", () => {
  it("is todo/connect's POST body, with nothing of it in the address", async () => {
    const fetcher = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ status: "invalid-link" }), {
          headers: { "Content-Type": "application/json" },
        }),
    );
    await todoApi.connect({ url: LINK }, { fetcher: fetcher as typeof fetch });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe("/api/todo/connect");
    expect(String(url)).not.toContain(TOKEN);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ url: LINK });
  });

  it("can't reach an address even from a submit before the script runs", () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <TooltipProvider>
          <ConnectForm />
        </TooltipProvider>
      </QueryClientProvider>,
    );
    const field = screen.getByLabelText("ELMS calendar link");
    // A field without a name is never sent by the browser's own submit,
    // and a form that posts puts what it sends in the body.
    expect(field).not.toHaveAttribute("name");
    const form = field.closest("form");
    expect(form).toHaveAttribute("method", "post");
    expect(form).not.toHaveAttribute("action");
  });
});
