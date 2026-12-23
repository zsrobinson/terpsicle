import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  type QueueItem,
  QueueListResultSchema,
  ResolveResultSchema,
} from "~/core/schema";
import { type ApiEnv, type ApiOptions, handleApi } from "../api/router";
import type { ModerationHandler } from "./handlers";
import { GUARD_MODEL } from "./models";
import { moderate } from "./service";
import { blankOldSnapshots, decisionsFor } from "./store";

const NOW = new Date("2027-01-10T12:00:00.000Z");

const heldAi = {
  run: vi.fn(async (model: string) =>
    model === GUARD_MODEL
      ? { response: { safe: false, categories: ["S10"] } }
      : { response: {} },
  ),
} as unknown as Ai;

// Identity's test mode (docs/AUTH.md): `tadmin` is an admin, `tstudent` isn't.
const ORIGIN = "http://localhost:3000";
const apiEnv: ApiEnv = {
  ...env,
  AI: heldAi,
  SIGN_IN_ENABLED: "true",
  AUTH_TEST_MODE: "true",
  AUTH_SECRET: "test-auth-secret-0123456789abcdefghijklmnopq",
};

type Who = "admin" | "student" | "nobody";
const cookies = new Map<Who, string>();

function post(path: string, body: unknown, cookie = ""): Request {
  return new Request(`${ORIGIN}/api/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      "Sec-Fetch-Site": "same-origin",
      Cookie: cookie,
    },
    body: JSON.stringify(body),
  });
}

/** Signs in through the real test-mode route and keeps the session cookie. */
async function signIn(who: Who, userId: string): Promise<void> {
  const response = await handleApi(
    post("auth/test-sign-in", { userId }),
    apiEnv,
    { waitUntil: () => undefined },
    NOW,
  );
  expect(response.status).toBe(200);
  cookies.set(
    who,
    response.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .join("; "),
  );
}

beforeAll(async () => {
  await signIn("admin", "tadmin");
  await signIn("student", "tstudent");
});

// Reviews: chat never reaches the owner's queue (2026-12-05).
let n = 0;
const heldText = (i: number) =>
  `held review ${i}: lectures were fine and the exams were fair enough.`;
async function holdOne(): Promise<string> {
  const targetId = `admin-review-${++n}`;
  const result = await moderate(
    apiEnv,
    { kind: "review", text: heldText(n), context: { targetId } },
    { now: NOW },
  );
  expect(result.decision).toBe("hold");
  return targetId;
}

async function call(
  name: string,
  body: unknown,
  options: ApiOptions = {},
  who: Who = "admin",
): Promise<Response> {
  return handleApi(
    post(`admin/moderation/${name}`, body, cookies.get(who) ?? ""),
    apiEnv,
    { waitUntil: () => undefined },
    NOW,
    options,
  );
}

async function queue(status = "open"): Promise<QueueItem[]> {
  const res = await call("queue", { status });
  return QueueListResultSchema.parse(await res.json()).items;
}

async function itemFor(targetId: string): Promise<QueueItem> {
  const item = (await queue()).find((i) => i.targetId === targetId);
  if (!item) throw new Error(`${targetId} isn't queued`);
  return item;
}

/** What the panel sends for a decision on an item it's showing. */
const decision = (
  item: QueueItem,
  action: "approve" | "remove",
  reason: string,
) => ({ id: item.id, textHash: item.textHash, action, reason });

describe("admin moderation API", () => {
  it("answers only the admin: 401 signed out, 403 for anyone else", async () => {
    expect((await call("queue", {}, {}, "nobody")).status).toBe(401);
    expect((await call("queue", {}, {}, "student")).status).toBe(403);
    expect((await call("queue", {}, {}, "admin")).status).toBe(200);
  });

  it("lists held items with no author, and counts what's open", async () => {
    const targetId = await holdOne();
    const res = await call("queue", {});
    const body = QueueListResultSchema.parse(await res.json());
    expect(body.open).toBeGreaterThanOrEqual(1);
    const item = body.items.find((i) => i.targetId === targetId);
    expect(item).toMatchObject({
      kind: "review",
      status: "open",
      text: heldText(n),
      resolution: null,
    });
    expect(item?.reasons).toContainEqual({
      code: "hate",
      source: "guard",
      action: "hold",
      category: "S10",
    });
    expect(Object.keys(item ?? {})).not.toContain("author");
  });

  it("approves and removes with a reason, tells the owning feature, and undoes", async () => {
    const handler = vi.fn<ModerationHandler>(async () => undefined);
    const options: ApiOptions = { moderationHandlers: { review: handler } };
    const approveId = await holdOne();
    const removeId = await holdOne();
    const toApprove = await itemFor(approveId);
    const toRemove = await itemFor(removeId);

    const approved = ResolveResultSchema.parse(
      await (
        await call("resolve", decision(toApprove, "approve", "fine"), options)
      ).json(),
    );
    expect(approved).toMatchObject({
      status: "ok",
      item: {
        status: "closed",
        closedAt: NOW.toISOString(),
        resolution: { decision: "publish", reason: "fine" },
      },
    });
    const removed = ResolveResultSchema.parse(
      await (
        await call("resolve", decision(toRemove, "remove", "hate"), options)
      ).json(),
    );
    expect(removed).toMatchObject({
      status: "ok",
      item: {
        status: "closed",
        resolution: { decision: "remove", reason: "hate" },
      },
    });
    // The feature hears the decision, and for a removal the owner's reason.
    expect(
      handler.mock.calls.map(([ref, decision, ctx]) => [
        ref,
        decision,
        ctx.reasons,
        ctx.now,
      ]),
    ).toEqual([
      [approveId, "publish", [], NOW],
      [
        removeId,
        "remove",
        [
          {
            code: "admin",
            source: "admin",
            action: "remove",
            adminReason: "hate",
          },
        ],
        NOW,
      ],
    ]);
    expect((await queue("closed")).map((i) => i.targetId)).toContain(removeId);

    // Undo puts it back, held, and says so to the feature.
    const undone = ResolveResultSchema.parse(
      await (await call("undo", { id: toRemove.id }, options)).json(),
    );
    expect(undone).toMatchObject({
      status: "ok",
      item: { status: "open", closedAt: null, resolution: null },
    });
    expect(handler).toHaveBeenLastCalledWith(
      removeId,
      "hold",
      expect.objectContaining({
        now: NOW,
        reasons: [{ code: "undo", source: "admin", action: "hold" }],
      }),
    );
    expect(
      (await decisionsFor(env.DB, "review", removeId)).map(
        (d) => `${d.decided_by}:${d.stage}:${d.verdict}:${d.reason ?? ""}`,
      ),
    ).toEqual([
      "system:model:hold:",
      "admin:human:remove:hate",
      "admin:human:hold:",
    ]);

    const again = await call("undo", { id: toRemove.id }, options);
    expect(await again.json()).toEqual({ status: "nothing-to-undo" });
  });

  it("records nothing when the owning feature fails", async () => {
    const targetId = await holdOne();
    const item = await itemFor(targetId);
    const failing: ApiOptions = {
      moderationHandlers: {
        review: async () => {
          throw new Error("room offline");
        },
      },
    };
    await expect(
      call("resolve", decision(item, "approve", "fine"), failing),
    ).rejects.toThrow("room offline");
    expect((await itemFor(targetId)).status).toBe("open");
  });

  it("decides nothing about words the owner hasn't read", async () => {
    const handler = vi.fn<ModerationHandler>(async () => undefined);
    const options: ApiOptions = { moderationHandlers: { review: handler } };
    const targetId = await holdOne();
    const seen = await itemFor(targetId);
    // The author edits while the panel's open; the edit is held on the same item.
    const text = `${heldText(n)} And now some words the owner never saw.`;
    await moderate(
      apiEnv,
      { kind: "review", text, context: { targetId } },
      { now: NOW },
    );
    for (const action of ["approve", "remove"] as const) {
      const late = await call(
        "resolve",
        decision(seen, action, "hate"),
        options,
      );
      expect(await late.json()).toEqual({ status: "changed" });
    }
    expect(handler).not.toHaveBeenCalled();
    const now = await itemFor(targetId);
    expect(now).toMatchObject({ id: seen.id, status: "open", text });
    const read = await call(
      "resolve",
      decision(now, "approve", "fine"),
      options,
    );
    expect(await read.json()).toMatchObject({ status: "ok" });
  });

  it("shows the owner an edit its own check hasn't answered for yet", async () => {
    const targetId = await holdOne();
    const seen = await itemFor(targetId);
    const edited = `${heldText(n)} And now some words nobody has read.`;
    // The feature already has the edit; the queue doesn't.
    const options: ApiOptions = {
      moderationHandlers: {
        review: async (_ref, _decision, { text }) =>
          text === edited ? undefined : { changedTo: edited },
      },
    };
    const early = await call(
      "resolve",
      decision(seen, "approve", "fine"),
      options,
    );
    expect(await early.json()).toEqual({ status: "changed" });
    const now = await itemFor(targetId);
    expect(now).toMatchObject({ id: seen.id, text: edited, scores: {} });
    const read = await call(
      "resolve",
      decision(now, "approve", "fine"),
      options,
    );
    expect(await read.json()).toMatchObject({ status: "ok" });
  });

  it("won't decide an item twice", async () => {
    const handler = vi.fn<ModerationHandler>(async () => undefined);
    const options: ApiOptions = { moderationHandlers: { review: handler } };
    const item = await itemFor(await holdOne());
    await call("resolve", decision(item, "remove", "hate"), options);
    // Another tab still shows it waiting.
    const again = await call(
      "resolve",
      decision(item, "approve", "fine"),
      options,
    );
    expect(await again.json()).toEqual({ status: "already-decided" });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("can decide an item it undid after its words were blanked", async () => {
    const targetId = await holdOne();
    const words = heldText(n);
    // As Reviews answers: nothing's applied to words the owner didn't see.
    const options: ApiOptions = {
      moderationHandlers: {
        review: async (_ref, _decision, { text }) =>
          text === undefined || text === words
            ? undefined
            : { changedTo: words },
      },
    };
    const resolve = async (item: QueueItem) =>
      ResolveResultSchema.parse(
        await (
          await call("resolve", decision(item, "remove", "hate"), options)
        ).json(),
      );
    const item = await itemFor(targetId);
    expect((await resolve(item)).status).toBe("ok");
    await blankOldSnapshots(env.DB, new Date(NOW.getTime() + 31 * 86_400_000));
    await call("undo", { id: item.id }, options);
    const undone = await itemFor(targetId);
    expect(undone.text).toBeNull();
    // Its words come back to be read first, and then it can be decided.
    expect((await resolve(undone)).status).toBe("changed");
    const back = await itemFor(targetId);
    expect(back.text).toBe(words);
    expect((await resolve(back)).status).toBe("ok");
  });

  it("won't undo onto an item that was held again since", async () => {
    const targetId = await holdOne();
    const first = await itemFor(targetId);
    await call("resolve", decision(first, "approve", "fine"));
    // The author edits; the edit is held again, as a new open row.
    await moderate(
      apiEnv,
      {
        kind: "review",
        text: `${heldText(n)} Edited, and held again.`,
        context: { targetId },
      },
      { now: NOW },
    );
    const undo = await call("undo", { id: first.id });
    expect(await undo.json()).toEqual({ status: "nothing-to-undo" });
  });

  it("answers not-found for an unknown item and rejects bad input", async () => {
    const unknown = await call("resolve", {
      id: "AAAAAAAAAAAAAAAAAAAAAA",
      textHash: "0".repeat(64),
      action: "remove",
      reason: "spam",
    });
    expect(await unknown.json()).toEqual({ status: "not-found" });
    expect(
      await (await call("undo", { id: "AAAAAAAAAAAAAAAAAAAAAA" })).json(),
    ).toEqual({ status: "not-found" });
    const bad = await call("resolve", {
      id: "AAAAAAAAAAAAAAAAAAAAAA",
      textHash: "0".repeat(64),
      action: "delete",
      reason: "spam",
    });
    expect(bad.status).toBe(400);
  });
});
