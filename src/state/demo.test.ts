import { beforeEach, expect, it, vi } from "vitest";
import { loadDemoState } from "./demo";
import { resetStores } from "./testing";
import { useWorkspace } from "./workspace-store";

beforeEach(() => {
  resetStores();
  vi.stubEnv("MODE", "mock");
  return () => vi.unstubAllEnvs();
});

it("a page that closed while the demo loaded writes nothing", async () => {
  useWorkspace.setState({ hydrated: false });
  let closed = false;
  const loading = loadDemoState(() => closed);
  closed = true;
  await loading;
  expect(useWorkspace.getState()).toMatchObject({ hydrated: false, plans: [] });

  await loadDemoState(() => false);
  expect(useWorkspace.getState().hydrated).toBe(true);
  expect(useWorkspace.getState().plans).not.toEqual([]);
});
