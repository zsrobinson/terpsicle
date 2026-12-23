import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureTermId, mockDataSource } from "~/fixtures";
import { INITIAL_CATALOG_STATE, useCatalog } from "~/state/catalog-store";
import { createBucketDataSource } from "~/state/data-source";
import { EMPTY_DRAFT } from "~/state/generate-drafts";
import { connectPublished } from "~/state/query/published";
import { createTestQueryClient } from "~/state/query/testing";
import { loadStores } from "~/state/testing";
import { createInProcessGenerator, type Generator } from "~/worker/generator";
import { runGenerate, setGenerator, useGenerateRun } from "./run-store";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

const draft = {
  ...EMPTY_DRAFT,
  items: [
    { kind: "course" as const, courseCode: "CMSC351", required: true },
    { kind: "course" as const, courseCode: "CMSC330", required: true },
  ],
};

describe("a Generate run", () => {
  beforeEach(async () => {
    await loadStores();
    await useCatalog.getState().ensureTerm(fixtureTermId);
    useGenerateRun.getState().reset();
  });

  it("says a department couldn't load rather than that nothing fits", async () => {
    const missing = createBucketDataSource({
      get: async (key) =>
        key.includes("/MATH") ? null : mockDataSource.get(key),
    });
    useCatalog.setState(INITIAL_CATALOG_STATE);
    useCatalog.getState().connect(createTestQueryClient(), missing);
    connectPublished(missing);
    await useCatalog.getState().loadTerms();
    vi.spyOn(console, "error").mockImplementation(() => {});
    setGenerator(createInProcessGenerator());
    await runGenerate(
      fixtureTermId,
      {
        ...EMPTY_DRAFT,
        items: [
          ...draft.items,
          { kind: "course", courseCode: "MATH240", required: true },
        ],
      },
      createTestQueryClient(),
    );
    expect(useCatalog.getState().byTerm[fixtureTermId]?.depts.MATH).toBe(
      "error",
    );
    expect(useGenerateRun.getState().status).toEqual({
      kind: "error",
      message:
        "Couldn't load MATH's courses. Check your connection and try again.",
    });
    setGenerator(null);
  });

  // Regression: in the browser, progress arrives over its own Comlink port,
  // so the last report can land after the result. It used to put the run
  // back to "Checked 29,413 combinations…" with no results shown.
  it("stays done when a progress report arrives after the result", async () => {
    const inner = createInProcessGenerator();
    const late: Generator = {
      run(request, input, onProgress) {
        const job = inner.run(request, input, () => {});
        return {
          result: job.result.then((result) => {
            setTimeout(() => onProgress({ steps: 42, found: 7 }), 0);
            return result;
          }),
          cancel: job.cancel,
        };
      },
    };
    setGenerator(late);
    await runGenerate(fixtureTermId, draft, createTestQueryClient());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(useGenerateRun.getState().status.kind).toBe("done");
    setGenerator(null);
  });
});
