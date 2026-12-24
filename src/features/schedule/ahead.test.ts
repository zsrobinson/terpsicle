import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aPlan } from "~/fixtures";
import { useCatalog } from "~/state/catalog-store";
import { TerpsicleDb } from "~/state/db";
import { resetStores } from "~/state/testing";
import { useWorkspace } from "~/state/workspace-store";
import { connectCatalog, readAhead, readSaved, takeSavedRead } from "./ahead";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("~/lib/config", async (original) => {
  const { clientConfig } = await original<typeof import("~/lib/config")>();
  return { clientConfig: { ...clientConfig, dataSource: "mock" } };
});

const plans = () => useWorkspace.getState().plans.map((p) => p.name);

describe("reading ahead of the scheduler's first draw", () => {
  beforeEach(async () => {
    takeSavedRead()?.db.close();
    resetStores();
    const db = new TerpsicleDb();
    await db.plans.clear();
    await db.plans.put(aPlan({ name: "Saved plan" }));
    db.close();
  });

  it("has the saved plans and the term list in before the page draws", async () => {
    await readAhead(new QueryClient(), new AbortController().signal);
    expect(plans()).toEqual(["Saved plan"]);
    expect(useCatalog.getState().terms).not.toBeNull();
  });

  it("leaves marking the workspace loaded to the page", async () => {
    await readAhead(new QueryClient(), new AbortController().signal);
    expect(useWorkspace.getState().hydrated).toBe(false);
  });

  it("hands what it read to one page only", async () => {
    await readAhead(new QueryClient(), new AbortController().signal);
    const taken = takeSavedRead();
    expect(taken).not.toBeNull();
    expect(takeSavedRead()).toBeNull();
    taken?.db.close();
  });

  it("gives the next visit nothing once the page was left undrawn", async () => {
    const load = new AbortController();
    await readAhead(new QueryClient(), load.signal);
    load.abort();
    expect(takeSavedRead()).toBeNull();
    // Or left before it had begun.
    await readAhead(new QueryClient(), load.signal);
    expect(takeSavedRead()).toBeNull();
  });

  it("keeps a dropped read out of the stores", async () => {
    const saved = readSaved();
    saved.drop();
    await saved.read;
    expect(plans()).toEqual([]);
    saved.db.close();
  });

  it("connects the catalog once for a client", async () => {
    const client = new QueryClient();
    await connectCatalog(client);
    const { source } = useCatalog.getState();
    await connectCatalog(client);
    expect(useCatalog.getState().source).toBe(source);
  });
});
