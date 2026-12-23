import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aPlan } from "~/fixtures";
import { clientConfig } from "~/lib/config";
import { TerpsicleDb } from "~/state/db";
import { resetStores } from "~/state/testing";
import { useWorkspace } from "~/state/workspace-store";
import { noteToast } from "~/ui/toast";
import { useBootstrap } from "./boot";

vi.mock("~/ui/toast", async (original) => ({
  ...(await original<typeof import("~/ui/toast")>()),
  noteToast: vi.fn(),
}));

const PLAN_ID = aPlan().id;
let db: TerpsicleDb;
let client: QueryClient;

const visit = async () => {
  const page = renderHook(() => useBootstrap(clientConfig, client));
  await waitFor(() => expect(useWorkspace.getState().hydrated).toBe(true));
  return page;
};
const rename = (name: string) =>
  useWorkspace.setState((s) => ({
    plans: s.plans.map((p) => ({ ...p, name })),
  }));

beforeEach(async () => {
  resetStores();
  useWorkspace.setState({ hydrated: false });
  localStorage.clear();
  client = new QueryClient();
  db = new TerpsicleDb();
  await db.plans.put(aPlan({ id: PLAN_ID, name: "Before" }));
});
afterEach(async () => {
  client.clear();
  db.close();
  await db.delete();
});

describe("leaving the scheduler", () => {
  it("saves what was changed just before", async () => {
    const page = await visit();
    rename("After");
    page.unmount();
    await waitFor(async () =>
      expect((await db.plans.get(PLAN_ID))?.name).toBe("After"),
    );
    expect(noteToast).not.toHaveBeenCalled();
  });

  it("shows it to whoever comes straight back", async () => {
    const page = await visit();
    rename("After");
    page.unmount();
    const back = await visit();
    expect(useWorkspace.getState().plans[0]?.name).toBe("After");
    back.unmount();
  });
});
