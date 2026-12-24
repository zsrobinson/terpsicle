import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type IsoDateTime,
  type Plan,
  SYNC_MAX_FOUR_YEAR_DOCS,
  SYNC_MAX_PLANS,
  SYNC_PULL_PAGE,
  type SyncPullInput,
  type SyncPushInput,
} from "~/core/schema";
import type { FourYearDoc } from "~/core/schema/four-year";
import {
  fourYearDocKey,
  planDocKey,
  SETTINGS_DOC_KEY,
  type SyncedTables,
  settingsDocOf,
} from "~/core/sync";
import {
  aBlock,
  aFourYear,
  aFourYearEntry,
  aPlan,
  aPlanCourse,
  archivedFixtureTermId,
  aSavedCourse,
  FakeSyncServer,
} from "~/fixtures";
import { ApiCallError } from "~/server/fns/api";
import {
  PUSH_DELAY_MS,
  RETRY_MIN_MS,
  SyncEngine,
  type SyncNotice,
} from "./engine";
import type { RemoteChange } from "./remote-change";
import type { SyncStatus } from "./status";
import {
  EMPTY_SNAPSHOT,
  memorySyncStorage,
  type SyncSnapshot,
} from "./storage";

// The device engine against a server in memory with the Worker's rules
// (src/fixtures/sync-server.ts; src/server/sync/fake-server.test.ts keeps the
// two alike). Each "device" has its own storage, as two browsers would.

const USER = "tstudent";
let clock = Date.parse("2026-10-01T15:00:00.000Z");
const now = (): IsoDateTime => new Date(clock).toISOString();

/** One lock for every engine on one browser (Web Locks in the app). */
function mutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
  };
}

const clone = <T>(value: T): T => structuredClone(value);

class Device {
  readonly storage: ReturnType<typeof memorySyncStorage>;
  readonly applied: RemoteChange[] = [];
  readonly notices: SyncNotice[] = [];
  readonly statuses: SyncStatus[] = [];
  online = true;
  signedOut = false;
  /** Makes the next call answer 401, as after a session ends elsewhere. */
  sessionGone = false;
  /**
   * What goes wrong with the next pushes, one each: it never arrives, its
   * reply is lost, or the page closes before the reply (it never comes).
   */
  lose: ("request" | "reply" | "page closed")[] = [];
  engine: SyncEngine;
  private ids = 0;

  constructor(
    readonly name: string,
    readonly server: FakeSyncServer,
    options: {
      snapshot?: SyncSnapshot;
      storage?: ReturnType<typeof memorySyncStorage>;
      lock?: <T>(task: () => Promise<T>) => Promise<T>;
    } = {},
  ) {
    this.storage = options.storage ?? memorySyncStorage(options.snapshot);
    const call = async <T>(answer: () => T): Promise<T> => {
      await Promise.resolve();
      if (this.sessionGone) throw new ApiCallError("unauthorized");
      if (!this.online) throw new ApiCallError("network");
      return clone(answer());
    };
    this.engine = new SyncEngine({
      userId: USER,
      client: {
        push: async (input: SyncPushInput) => {
          const lost = this.lose.shift();
          if (lost === "request") throw new ApiCallError("network");
          const answer = await call(() => server.push(clone(input)));
          if (lost === "reply") throw new ApiCallError("network");
          if (lost === "page closed") await new Promise(() => {});
          return answer;
        },
        pull: (input: SyncPullInput) => call(() => server.pull(input)),
      },
      storage: this.storage,
      apply: (change) => this.applied.push(change),
      enqueue: (write) => void write(),
      flushed: async () => {},
      lock: options.lock ?? mutex(),
      now,
      newId: () => `${name}_copy_${++this.ids}`,
      notify: (notice) => this.notices.push(notice),
      status: (status) => this.statuses.push(status),
      signedOut: () => {
        this.signedOut = true;
      },
      isOnline: () => this.online,
      isVisible: () => true,
    });
  }

  get tables(): SyncedTables {
    return this.storage.snapshot.tables;
  }

  get flags() {
    return this.storage.snapshot.sync.docs;
  }

  plan(id: string): Plan | undefined {
    return this.tables.plans.find((p) => p.id === id);
  }

  names(): string[] {
    return this.tables.plans.map((p) => p.name).sort();
  }

  /** The person edits: the store writes the tables, then tells the engine. */
  edit(recipe: (t: SyncedTables) => SyncedTables): void {
    const prev = this.tables;
    const next = recipe(prev);
    this.storage.snapshot = { ...this.storage.snapshot, tables: next };
    this.engine.noteEdit(prev, next);
  }

  editPlan(id: string, change: Partial<Plan>): void {
    this.edit((t) => ({
      ...t,
      plans: t.plans.map((p) => (p.id === id ? { ...p, ...change } : p)),
    }));
  }

  status(): SyncStatus | undefined {
    return this.statuses.at(-1);
  }

  /** Waits for the debounced push, and whatever it started. */
  async settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(PUSH_DELAY_MS);
    await this.engine.idle();
  }
}

const planA = aPlan({ id: "plan_a_0001", name: "Schedule A" });
const planB = aPlan({
  id: "plan_b_0001",
  name: "Schedule B",
  order: 1,
  courses: [aSavedCourse()],
});

/** A device already signed in and in step with the server. */
async function syncedDevice(
  name: string,
  server: FakeSyncServer,
): Promise<Device> {
  const device = new Device(name, server, {
    snapshot: { ...EMPTY_SNAPSHOT, userId: USER },
  });
  await device.engine.start();
  return device;
}

let server: FakeSyncServer;
const devices: Device[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  clock = Date.parse("2026-10-01T15:00:00.000Z");
  server = new FakeSyncServer(now);
});

afterEach(() => {
  for (const d of devices.splice(0)) d.engine.stop();
  vi.useRealTimers();
});

function track(device: Device): Device {
  devices.push(device);
  return device;
}

describe("pushing", () => {
  it("pushes an edit a second after it, and only once for a burst", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [planA] }));
    a.editPlan(planA.id, { name: "Fall" });
    a.editPlan(planA.id, { name: "Fall plan" });
    await vi.advanceTimersByTimeAsync(PUSH_DELAY_MS - 1);
    expect(server.calls.filter((c) => c.kind === "push")).toEqual([]);
    expect(a.status()).toBe("saving");

    await a.settle();
    const pushes = server.calls.filter((c) => c.kind === "push");
    expect(pushes).toHaveLength(1);
    expect(server.plans().get(planA.id)?.name).toBe("Fall plan");
    expect(a.flags[planDocKey(planA.id)]).toEqual({
      rev: 1,
      dirty: false,
      inFlight: false,
    });
    expect(a.status()).toBe("saved");
  });

  it("pushes the settings doc when blocks, colors or travel change", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({
      ...t,
      blocks: [aBlock()],
      colors: { CMSC351: "teal" },
    }));
    await a.settle();
    const stored = server.docs.get("settings:settings");
    expect(stored?.body).toEqual(settingsDocOf(a.tables));
    // The base is what was saved: the next conflict is settled from it.
    expect(a.storage.snapshot.base).toEqual(settingsDocOf(a.tables));
  });

  it("deletes a plan with a tombstone, and never pushes one it never saved", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [planA, planB] }));
    await a.settle();
    const draft = aPlan({ id: "plan_draft_01", name: "Draft", courses: [] });
    a.edit((t) => ({ ...t, plans: [...t.plans, { ...draft, name: "Try" }] }));
    a.edit((t) => ({
      ...t,
      plans: t.plans.filter((p) => p.id !== planB.id && p.id !== draft.id),
    }));
    await a.settle();
    expect(server.docs.get(`plan:${planB.id}`)?.body).toBeNull();
    expect(server.docs.has(`plan:${draft.id}`)).toBe(false);
    expect(a.flags[planDocKey(draft.id)]).toBeUndefined();
  });

  it("doesn't push a plan the app made on its own until it's touched", async () => {
    const a = track(await syncedDevice("a", server));
    const auto = aPlan({ id: "plan_auto_001", courses: [] });
    a.edit((t) => ({ ...t, plans: [auto] }));
    await a.settle();
    expect(server.plans().size).toBe(0);
    a.editPlan(auto.id, { courses: [aPlanCourse()] });
    await a.settle();
    expect(server.plans().has(auto.id)).toBe(true);
  });

  it("saves an empty schedule the person added, so the next pull leaves it", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    const b = track(await syncedDevice("b", server));
    const added = aPlan({
      id: "plan_added_01",
      name: "Schedule B",
      order: 1,
      courses: [],
    });
    a.edit((t) => ({ ...t, plans: [...t.plans, added] }));
    b.editPlan(planA.id, { name: "Fall" });
    await b.settle();
    await vi.advanceTimersByTimeAsync(60_000);
    await a.settle();
    expect(a.names()).toEqual(["Fall", "Schedule B"]);
    expect(server.plans().get(added.id)?.name).toBe("Schedule B");
  });

  it("puts an empty schedule back on the account when its delete is undone", async () => {
    const a = track(await syncedDevice("a", server));
    const empty = aPlan({ id: "plan_empty_01", name: "Fall", courses: [] });
    a.edit((t) => ({ ...t, plans: [empty] }));
    await a.settle();
    a.editPlan(empty.id, { name: "Schedule B" });
    await a.settle();
    // Its term's last: the app makes one in its place, in the same step.
    const own = aPlan({
      id: "plan_auto_01",
      courses: [],
      createdAt: "2026-10-05T15:00:00.000Z",
    });
    a.edit((t) => ({ ...t, plans: [own] }));
    await a.settle();
    expect([...server.plans().keys()]).toEqual([]);
    a.edit((t) => ({ ...t, plans: [{ ...empty, name: "Schedule B" }] }));
    await a.settle();
    expect(server.plans().get(empty.id)?.name).toBe("Schedule B");
  });

  it("sends again a push the page never heard back from", async () => {
    const snapshot: SyncSnapshot = {
      ...EMPTY_SNAPSHOT,
      userId: USER,
      tables: { ...EMPTY_SNAPSHOT.tables, plans: [planA] },
      sync: {
        cursor: 0,
        docs: {
          [planDocKey(planA.id)]: { rev: 0, dirty: false, inFlight: true },
        },
      },
    };
    const a = track(new Device("a", server, { snapshot }));
    await a.engine.start();
    expect(server.plans().get(planA.id)).toEqual(planA);
    expect(a.flags[planDocKey(planA.id)]?.inFlight).toBe(false);
  });

  it("says the account is full and keeps the new plan here", async () => {
    for (let i = 0; i < SYNC_MAX_PLANS; i++) {
      server.push({
        docs: [
          {
            kind: "plan",
            id: `plan_${String(i).padStart(4, "0")}_full`,
            baseRev: 0,
            body: aPlan({ id: `plan_${String(i).padStart(4, "0")}_full` }),
          },
        ],
      });
    }
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [...t.plans, planB] }));
    await a.settle();
    expect(server.plans().has(planB.id)).toBe(false);
    expect(a.plan(planB.id)).toEqual(planB);
    expect(a.notices).toContainEqual({ kind: "too-many-plans", doc: "plan" });
    expect(a.status()).toBe("full");
    expect(await a.engine.flush()).toBe(false);
  });
});

describe("pulling", () => {
  it("brings another device's edits, and replaces nothing it's still saving", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, plans: [planA, planB] }));
    await a.settle();

    await b.engine.sync();
    expect(b.plan(planA.id)).toEqual(planA);
    expect(b.plan(planB.id)).toEqual(planB);
    expect(
      b.applied
        .at(-1)
        ?.plans?.map(([id]) => id)
        .sort(),
    ).toEqual([planA.id, planB.id]);
    // Pulled docs aren't edits: nothing to push back.
    await b.settle();
    expect(server.calls.filter((c) => c.kind === "push")).toHaveLength(1);

    a.editPlan(planA.id, { name: "Spring" });
    await a.settle();
    b.online = false;
    b.editPlan(planA.id, { name: "Mine" });
    b.online = true;
    // A pull alone leaves the unsaved edit alone; its push settles it.
    await b.engine.sync();
    expect(b.names()).toContain("Spring");
  });

  it("pulls Terpsicle Plan's four-year docs too, apart from a plan with the same id", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    const fourYear = aFourYear({ id: planA.id });
    server.push({
      docs: [
        { kind: "four-year", id: fourYear.id, baseRev: 0, body: fourYear },
      ],
    });
    // Same id as a plan, different kind: the plan and its flags stay put.
    const before = a.storage.snapshot;
    await a.engine.sync();
    expect(a.tables.plans).toEqual(before.tables.plans);
    expect(a.tables.fourYear).toEqual([fourYear]);
    expect(a.flags[planDocKey(planA.id)]).toEqual(
      before.sync.docs[planDocKey(planA.id)],
    );
    expect(a.flags[fourYearDocKey(fourYear.id)]).toEqual({
      rev: server.head,
      dirty: false,
      inFlight: false,
    });
    expect(a.applied.at(-1)?.fourYear).toEqual([[fourYear.id, fourYear]]);

    // A new device joining the account gets it too.
    const b = track(new Device("b", server));
    await b.engine.start();
    expect(b.tables.plans).toEqual([planA]);
    expect(b.tables.fourYear).toEqual([fourYear]);
  });

  it("pulls on the interval, and page by page", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    // As many plans as an account holds, and the settings doc: two pages.
    const plans = Array.from({ length: SYNC_MAX_PLANS }, (_, i) =>
      aPlan({ id: `plan_${String(i).padStart(4, "0")}_many`, order: i }),
    );
    a.edit((t) => ({ ...t, plans, blocks: [aBlock()] }));
    await a.settle();
    expect(server.plans().size).toBe(SYNC_MAX_PLANS);

    await vi.advanceTimersByTimeAsync(60_000);
    await b.engine.idle();
    expect(b.tables.plans).toHaveLength(SYNC_MAX_PLANS);
    expect(b.tables.blocks).toEqual([aBlock()]);
    const pulls = server.calls.filter((c) => c.kind === "pull");
    expect(pulls.slice(-2).map((c) => c.input)).toEqual([
      { since: 0 },
      { since: SYNC_PULL_PAGE, fromStart: true },
    ]);
  });

  it("drops the app's own empty plan when the account's plans arrive in its term", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [planB] }));
    await a.settle();
    const b = track(
      new Device("b", server, {
        snapshot: { ...EMPTY_SNAPSHOT, userId: USER },
      }),
    );
    const auto = aPlan({ id: "plan_auto_b01", courses: [] });
    b.edit((t) => ({ ...t, plans: [auto] }));
    await b.engine.start();
    expect(b.tables.plans.map((p) => p.id)).toEqual([planB.id]);
    expect(b.applied.at(-1)?.plans).toContainEqual([auto.id, null]);
  });
});

describe("conflicts", () => {
  it("keeps both when two devices change the same plan: the other's, and a copy of this one's", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    await b.engine.sync();

    b.online = false;
    b.editPlan(planA.id, { courses: [aSavedCourse("ENGL101")] });
    await b.settle();
    expect(b.status()).toBe("offline");

    a.editPlan(planA.id, { courses: [aSavedCourse("MATH140")] });
    await a.settle();

    b.online = true;
    await b.engine.sync();
    const copy = b.tables.plans.find((p) => p.name === "Schedule A (copy)");
    expect(b.plan(planA.id)?.courses.map((c) => c.courseCode)).toEqual([
      "MATH140",
    ]);
    expect(copy?.courses.map((c) => c.courseCode)).toEqual(["ENGL101"]);
    expect(b.notices).toContainEqual({
      kind: "conflict-copy",
      from: "Schedule A",
      to: "Schedule A (copy)",
    });
    // The copy is a new plan, saved like any other.
    expect(copy && server.plans().get(copy.id)).toEqual(copy);
    expect(b.status()).toBe("saved");

    await a.engine.sync();
    expect(a.names()).toEqual(["Schedule A", "Schedule A (copy)"]);
  });

  it("takes the other device's version when both hold the same work", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    await b.engine.sync();
    b.online = false;
    b.editPlan(planA.id, { name: "Same" });
    await b.settle();
    a.editPlan(planA.id, { name: "Same", order: 3 });
    await a.settle();
    b.online = true;
    await b.engine.sync();
    expect(b.names()).toEqual(["Same"]);
    expect(b.plan(planA.id)?.order).toBe(3);
  });

  it("lets an edit beat a delete, either way", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, plans: [planA, planB] }));
    await a.settle();
    await b.engine.sync();

    // Deleted on A, edited on B: it's saved again.
    b.online = false;
    b.editPlan(planA.id, { name: "Kept" });
    a.edit((t) => ({ ...t, plans: t.plans.filter((p) => p.id !== planA.id) }));
    await a.settle();
    // Deleted on B, edited on A: it comes back.
    b.edit((t) => ({ ...t, plans: t.plans.filter((p) => p.id !== planB.id) }));
    a.editPlan(planB.id, { name: "Back" });
    await a.settle();

    b.online = true;
    await b.engine.sync();
    expect(b.names()).toEqual(["Back", "Kept"]);
    expect(server.plans().get(planA.id)?.name).toBe("Kept");
    await a.engine.sync();
    expect(a.names()).toEqual(["Back", "Kept"]);
  });

  it("settles the settings doc per key: each device keeps the keys it changed", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    const lunch = aBlock({ id: "block_lunch_1" });
    a.edit((t) => ({ ...t, blocks: [lunch], colors: { CMSC351: "blue" } }));
    await a.settle();
    await b.engine.sync();

    b.online = false;
    b.edit((t) => ({ ...t, colors: { CMSC351: "pink" } }));
    await b.settle();
    a.edit((t) => ({ ...t, blocks: [{ ...lunch, label: "Work" }] }));
    await a.settle();
    b.online = true;
    await b.engine.sync();

    expect(b.tables.blocks.map((x) => x.label)).toEqual(["Work"]);
    expect(b.tables.colors).toEqual({ CMSC351: "pink" });
    expect(server.docs.get("settings:settings")?.body).toEqual(
      settingsDocOf(b.tables),
    );
    expect(b.applied.at(-1)?.settings).toEqual(settingsDocOf(b.tables));
  });
});

describe("the first sign-in on a device", () => {
  it("uploads this device's plans and says so", async () => {
    const a = track(
      new Device("a", server, {
        snapshot: {
          ...EMPTY_SNAPSHOT,
          tables: { ...EMPTY_SNAPSHOT.tables, plans: [planA, planB] },
        },
      }),
    );
    await a.engine.start();
    expect([...server.plans().keys()].sort()).toEqual([planA.id, planB.id]);
    expect(a.storage.snapshot.userId).toBe(USER);
    expect(a.notices).toEqual([
      {
        kind: "first-sign-in",
        reset: false,
        uploaded: 2,
        fromAccount: 0,
        fourYear: { uploaded: 0, fromAccount: 0, open: null },
        renamed: [],
        copies: [],
      },
    ]);
  });

  it("keeps both when the account has a plan by the same name, and drops nothing", async () => {
    const other = track(await syncedDevice("other", server));
    const theirs = aPlan({ id: "plan_theirs_1", name: "Schedule A" });
    other.edit((t) => ({ ...t, plans: [theirs] }));
    await other.settle();

    const a = track(
      new Device("a", server, {
        snapshot: {
          ...EMPTY_SNAPSHOT,
          tables: { ...EMPTY_SNAPSHOT.tables, plans: [planA] },
        },
      }),
    );
    await a.engine.start();
    expect(a.names()).toEqual(["Schedule A", "Schedule A (copy)"]);
    expect(server.plans().size).toBe(2);
    expect(a.notices.at(-1)).toMatchObject({
      kind: "first-sign-in",
      uploaded: 1,
      fromAccount: 1,
      renamed: [{ from: "Schedule A", to: "Schedule A (copy)" }],
    });
  });

  it("joins again, keeping everything, when the server can't continue the cursor", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, plans: [planA, planB] }));
    await a.settle();
    await b.engine.sync();
    const cursor = b.storage.snapshot.sync.cursor;

    // A deletes Schedule B; the tombstone is pruned before B hears of it.
    a.edit((t) => ({ ...t, plans: t.plans.filter((p) => p.id !== planB.id) }));
    await a.settle();
    a.editPlan(planA.id, { name: "Later" });
    await a.settle();
    clock += 31 * 86_400_000;
    server.prune(now());
    expect(server.prunedThrough).toBeGreaterThan(cursor);

    await b.engine.sync();
    const pulls = server.calls.filter(
      (c): c is { kind: "pull"; input: SyncPullInput } => c.kind === "pull",
    );
    expect(pulls.at(-1)?.input.since).toBe(0);
    // Nothing is dropped: B's copy of Schedule B goes up again as new.
    expect(b.names()).toEqual(["Later", "Schedule B"]);
    expect(server.plans().has(planB.id)).toBe(true);
  });

  it("a new device's first edits stay edits when the account's last change was a delete pruned since", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [planA, planB] }));
    await a.settle();
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    clock += 31 * 86_400_000;
    server.prune(now());

    const b = track(new Device("b", server));
    await b.engine.start();
    // Offline for the edit, so the next sync pulls before it pushes.
    b.online = false;
    b.editPlan(planA.id, { name: "Renamed" });
    await b.settle();
    b.online = true;
    await b.engine.sync();
    expect(b.names()).toEqual(["Renamed"]);
    expect([...server.plans().values()].map((p) => p.name)).toEqual([
      "Renamed",
    ]);
  });

  it("joins an account of more than a page whose newer deletes were pruned", async () => {
    const a = track(await syncedDevice("a", server));
    const plans = Array.from({ length: SYNC_MAX_PLANS }, (_, i) =>
      aPlan({ id: `plan_${String(i).padStart(4, "0")}_many`, order: i }),
    );
    const fourYear = ["one", "two"].map((name) =>
      aFourYear({ id: `fouryear_${name}_0001`, name }),
    );
    a.edit((t) => ({ ...t, plans }));
    await a.settle();
    a.edit((t) => ({ ...t, fourYear, blocks: [aBlock()] }));
    await a.settle();
    // The newest rev is a delete, past the first page's last doc.
    a.edit((t) => ({ ...t, fourYear: fourYear.slice(0, 1) }));
    await a.settle();
    clock += 31 * 86_400_000;
    server.prune(now());
    expect(server.prunedThrough).toBe(server.head);
    expect(server.docs.size).toBeGreaterThan(SYNC_PULL_PAGE);

    const b = track(new Device("b", server));
    await b.engine.start();
    expect(b.status()).toBe("saved");
    expect(b.tables.plans).toHaveLength(SYNC_MAX_PLANS);
    expect(b.tables.blocks).toEqual([aBlock()]);
  });

  /**
   * What migrations/0025_sync_encryption.sql does to an account: its docs
   * go, and its head moves on one with every older rev counted as pruned,
   * so any cursor from before gets `reset` however far new revs go.
   */
  const clearLike0025 = () => {
    server.docs.clear();
    server.head += 1;
    server.prunedThrough = server.head;
  };

  it("uploads everything again, with no copies, after the server is emptied", async () => {
    // migrations/0025_sync_encryption.sql empties sync_docs rather than
    // sealing plain rows in place: every device's next pull answers
    // `reset`, and first sign-in's merge has to put it all back.
    const cs = aFourYear({ id: "fouryear_cs_0001", name: "CS major" });
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({
      ...t,
      plans: [planA, planB],
      fourYear: [cs],
      blocks: [aBlock()],
      colors: { CMSC351: "teal" },
    }));
    await a.settle();
    await b.engine.sync();
    // a's next sync pulls its own saves: every device is past cursor 0.
    await a.engine.sync();
    const before = {
      plans: server.plans(),
      fourYear: server.docs.get(`four-year:${cs.id}`)?.body,
      settings: server.docs.get("settings:settings")?.body,
    };
    expect(b.tables.plans).toEqual(a.tables.plans);

    clearLike0025();
    const calls = server.calls.length;

    await a.engine.sync();
    await b.engine.sync();
    // Each device was told to start over, and pulled from 0.
    const pulls = server.calls
      .slice(calls)
      .flatMap((c) => (c.kind === "pull" ? [c.input.since] : []));
    expect(pulls.filter((since) => since === 0).length).toBeGreaterThan(1);
    for (const device of [a, b]) {
      expect(device.names()).toEqual(["Schedule A", "Schedule B"]);
      expect(device.tables.fourYear).toEqual([cs]);
      // Nothing was copied or renamed: a reset with no copies says nothing.
      for (const notice of device.notices)
        expect(notice).toMatchObject({
          kind: "first-sign-in",
          reset: true,
          copies: [],
          renamed: [],
        });
    }
    expect(server.plans()).toEqual(before.plans);
    expect(server.docs.get(`four-year:${cs.id}`)?.body).toEqual(
      before.fourYear,
    );
    expect(server.docs.get("settings:settings")?.body).toEqual(before.settings);
    // Both devices are in step again: an edit flows as before.
    a.editPlan(planA.id, { name: "After" });
    await a.settle();
    await b.engine.sync();
    expect(b.plan(planA.id)?.name).toBe("After");
  });

  it("starting over keeps an empty schedule the person added, not the app's own", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    await a.engine.sync();
    await b.engine.sync();
    const added = aPlan({
      id: "plan_added_01",
      name: "Schedule B",
      order: 1,
      courses: [],
    });
    const own = aPlan({
      id: "plan_auto_01",
      termId: archivedFixtureTermId,
      courses: [],
    });
    a.online = false;
    a.edit((t) => ({ ...t, plans: [...t.plans, added, own] }));
    await a.settle();

    clearLike0025();
    await b.engine.sync();
    const theirs = aPlan({
      id: "plan_theirs_1",
      termId: archivedFixtureTermId,
      name: "Summer",
    });
    b.edit((t) => ({ ...t, plans: [...t.plans, theirs] }));
    await b.settle();
    a.online = true;
    await a.engine.sync();
    await a.settle();
    expect(a.names()).toEqual(["Schedule A", "Schedule B", "Summer"]);
    expect([...server.plans().keys()].sort()).toEqual(
      [planA.id, added.id, theirs.id].sort(),
    );
  });

  it("starts a device over even when another has uploaded and edited past its cursor", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({
      ...t,
      plans: [planA, planB],
      colors: { CMSC351: "teal" },
    }));
    await a.settle();
    for (const name of ["Schedule B 1", "Schedule B 2", "Schedule B"]) {
      a.editPlan(planB.id, { name });
      await a.settle();
    }
    await b.engine.sync();
    await a.engine.sync();
    const cursor = b.storage.snapshot.sync.cursor;
    expect(cursor).toBeGreaterThan(0);

    clearLike0025();
    // a comes back first with a plan made meanwhile, uploads everything
    // again and edits, so the new revs pass b's cursor (had revs started
    // over at 1, b's next page would skip what went up again).
    const planC = aPlan({
      id: "plan_c_0001",
      name: "Schedule C",
      order: 2,
      courses: [aSavedCourse()],
    });
    a.edit((t) => ({ ...t, plans: [...t.plans, planC] }));
    await a.settle();
    await a.engine.sync();
    for (let n = 1; n <= 2 || server.head <= cursor + 2; n++) {
      a.editPlan(planA.id, { name: `Schedule A ${n}` });
      await a.settle();
    }
    await b.engine.sync();
    expect(b.names()).toEqual(a.names());
    expect(b.names().some((name) => name.includes("(copy)"))).toBe(false);
    // An edit on b flows back without a conflict.
    b.editPlan(planB.id, { name: "From b" });
    await b.settle();
    await a.engine.sync();
    expect(a.names()).toEqual(b.names());
    expect(a.names().some((name) => name.includes("(copy)"))).toBe(false);
  });
});

describe("a push whose reply is lost", () => {
  const withCourses = (...codes: string[]) =>
    codes.map((code) => aSavedCourse(code));
  const codes = (plan: Plan | undefined) =>
    plan?.courses.map((c) => c.courseCode);

  /** In step with the server, which holds `planA`. */
  async function saved(name = "a"): Promise<Device> {
    const device = track(await syncedDevice(name, server));
    device.edit((t) => ({ ...t, plans: [planA] }));
    await device.settle();
    return device;
  }

  const expectOnePlan = (device: Device, ...expected: string[]) => {
    expect(device.names()).toEqual(["Schedule A"]);
    expect(codes(device.plan(planA.id))).toEqual(expected);
    expect([...server.plans().keys()]).toEqual([planA.id]);
    expect(codes(server.plans().get(planA.id))).toEqual(expected);
    expect(device.notices).toEqual([]);
    expect(device.flags[planDocKey(planA.id)]).toEqual({
      rev: server.docs.get(`plan:${planA.id}`)?.rev,
      dirty: false,
      inFlight: false,
    });
  };

  it("leaves one plan with the next edit in it, not a copy", async () => {
    const a = track(await syncedDevice("a", server));
    a.lose = ["reply"];
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    expect(server.plans().has(planA.id)).toBe(true);
    a.editPlan(planA.id, { courses: withCourses("CMSC131", "MATH140") });
    await a.settle();
    expectOnePlan(a, "CMSC131", "MATH140");
  });

  it("does so after the page closed on it too", async () => {
    const a = await saved();
    a.lose = ["page closed"];
    a.editPlan(planA.id, { courses: withCourses("CMSC131") });
    await vi.advanceTimersByTimeAsync(PUSH_DELAY_MS);
    expect(codes(server.plans().get(planA.id))).toEqual(["CMSC131"]);
    a.engine.stop();

    const again = track(new Device("again", server, { storage: a.storage }));
    // Edited before the new page's first step.
    again.editPlan(planA.id, { courses: withCourses("CMSC131", "MATH140") });
    await again.engine.start();
    await again.settle();
    expectOnePlan(again, "CMSC131", "MATH140");
  });

  it("does so when it never arrived, and when two in a row are lost, whichever was saved", async () => {
    for (const lose of [
      ["request"],
      ["reply", "reply"],
      ["request", "reply"],
      ["reply", "request"],
    ] as const) {
      server = new FakeSyncServer(now);
      const a = await saved();
      a.lose = [...lose];
      const taken: string[] = [];
      for (const code of ["CMSC131", "MATH140"].slice(0, lose.length)) {
        taken.push(code);
        a.editPlan(planA.id, { courses: withCourses(...taken) });
        await a.settle();
      }
      expect(a.lose).toEqual([]);
      a.editPlan(planA.id, { courses: withCourses(...taken, "ENGL101") });
      await a.settle();
      expectOnePlan(a, ...taken, "ENGL101");
    }
  });

  it("still keeps both when another device changed the plan since", async () => {
    const a = await saved();
    const b = track(await syncedDevice("b", server));
    a.lose = ["reply"];
    a.editPlan(planA.id, { courses: withCourses("CMSC131") });
    await a.settle();
    await b.engine.sync();
    b.editPlan(planA.id, { courses: withCourses("CMSC131", "HIST200") });
    await b.settle();
    a.editPlan(planA.id, { courses: withCourses("CMSC131", "MATH140") });
    await a.settle();
    expect(a.names()).toEqual(["Schedule A", "Schedule A (copy)"]);
    expect(codes(a.plan(planA.id))).toEqual(["CMSC131", "HIST200"]);
    expect(
      codes(a.tables.plans.find((p) => p.name === "Schedule A (copy)")),
    ).toEqual(["CMSC131", "MATH140"]);
    expect(server.plans().size).toBe(2);
  });

  it("forgets what it sent once the server answers, so an old version there is another device's", async () => {
    const a = await saved();
    const old = withCourses("CMSC131");
    a.lose = ["reply"];
    a.editPlan(planA.id, { courses: old });
    await a.settle();
    a.editPlan(planA.id, { courses: withCourses("MATH140") });
    await a.settle();
    // Another device puts the plan back exactly as this one once sent it.
    const b = track(await syncedDevice("b", server));
    b.editPlan(planA.id, { courses: old });
    await b.settle();
    a.editPlan(planA.id, { courses: withCourses("ENGL101") });
    await a.settle();
    expect(a.names()).toEqual(["Schedule A", "Schedule A (copy)"]);
  });

  it("doesn't bring back a plan deleted here after it", async () => {
    // The first push of a new plan, and a later one.
    for (const first of [true, false]) {
      server = new FakeSyncServer(now);
      const a = first ? track(await syncedDevice("a", server)) : await saved();
      a.lose = ["reply"];
      a.edit((t) => ({ ...t, plans: [{ ...planA, name: "Mine" }] }));
      await a.settle();
      expect(server.plans().get(planA.id)?.name).toBe("Mine");
      a.edit((t) => ({ ...t, plans: [] }));
      await a.settle();
      await a.engine.sync();
      expect(a.tables.plans).toEqual([]);
      expect(server.plans().size).toBe(0);
    }
  });

  it("keeps a four-year plan whole too", async () => {
    const a = track(await syncedDevice("a", server));
    const doc = aFourYear({ id: "fouryear_lost_01", name: "CS major" });
    a.lose = ["reply"];
    a.edit((t) => ({ ...t, fourYear: [doc] }));
    await a.settle();
    const entries = [aFourYearEntry({ id: "entry_math140", code: "MATH140" })];
    a.edit((t) => ({ ...t, fourYear: [{ ...doc, entries }] }));
    await a.settle();
    expect(a.tables.fourYear).toEqual([{ ...doc, entries }]);
    expect(server.docs.get(`four-year:${doc.id}`)?.body).toEqual({
      ...doc,
      entries,
    });
    expect(server.docs.size).toBe(1);
    expect(a.notices).toEqual([]);
  });

  it("keeps a setting put back as it was, and a block removed again", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, colors: { CMSC351: "teal" } }));
    await a.settle();
    a.lose = ["reply"];
    a.edit((t) => ({ ...t, colors: { CMSC351: "amber" }, blocks: [aBlock()] }));
    await a.settle();
    a.edit((t) => ({ ...t, colors: { CMSC351: "teal" }, blocks: [] }));
    await a.settle();
    expect(a.tables.colors).toEqual({ CMSC351: "teal" });
    expect(a.tables.blocks).toEqual([]);
    expect(server.docs.get("settings:settings")?.body).toEqual(
      settingsDocOf(a.tables),
    );
  });

  it("goes with the account's flags on a sign-out: signing in again keeps both", async () => {
    const a = await saved();
    a.lose = ["reply"];
    a.editPlan(planA.id, { courses: withCourses("CMSC131") });
    await a.settle();
    a.engine.stop();
    await a.storage.clearSync();
    expect(a.flags).toEqual({});

    const again = track(new Device("again", server, { storage: a.storage }));
    again.editPlan(planA.id, { courses: withCourses("CMSC131", "MATH140") });
    await again.engine.start();
    await again.settle();
    expect(again.names()).toEqual(["Schedule A", "Schedule A (copy)"]);
    expect(server.plans().size).toBe(2);
  });

  it("means nothing to another account signed in on the device", async () => {
    const snapshot: SyncSnapshot = {
      ...EMPTY_SNAPSHOT,
      userId: "someone",
      tables: { ...EMPTY_SNAPSHOT.tables, plans: [{ ...planA, name: "Now" }] },
      sync: {
        cursor: 0,
        docs: {
          [planDocKey(planA.id)]: {
            rev: 0,
            dirty: true,
            inFlight: false,
            sent: [planA],
          },
        },
      },
    };
    await saved("theirs");
    const a = track(new Device("a", server, { snapshot }));
    await a.engine.start();
    expect(a.names()).toEqual(["Now (copy)", "Schedule A"]);
    expect(server.plans().size).toBe(2);
  });
});

describe("staying calm", () => {
  it("waits offline, retries with backoff, and saves once back", async () => {
    const a = track(await syncedDevice("a", server));
    a.online = false;
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    expect(a.status()).toBe("offline");

    // Online as far as the browser knows, but the requests fail.
    let attempts = 0;
    const push = server.push.bind(server);
    server.push = (input) => {
      attempts++;
      if (attempts < 3) throw new ApiCallError("network");
      return push(input);
    };
    a.online = true;
    await a.engine.sync();
    expect(attempts).toBe(1);
    expect(a.status()).toBe("offline");
    await vi.advanceTimersByTimeAsync(RETRY_MIN_MS);
    await a.engine.idle();
    expect(attempts).toBe(2);
    // The next wait doubles.
    await vi.advanceTimersByTimeAsync(RETRY_MIN_MS);
    await a.engine.idle();
    expect(attempts).toBe(2);
    await vi.advanceTimersByTimeAsync(RETRY_MIN_MS);
    await a.engine.idle();
    expect(attempts).toBe(3);
    expect(server.plans().has(planA.id)).toBe(true);
    expect(a.status()).toBe("saved");
  });

  it("says nothing of a step the page left under way", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = track(await syncedDevice("a", server));
    // The page closes its database as it goes.
    const step = a.engine.sync();
    vi.spyOn(a.storage, "update").mockRejectedValue(
      new Error("DatabaseClosedError"),
    );
    await Promise.resolve();
    a.engine.stop();
    await step;
    expect(error).not.toHaveBeenCalled();
    // A session that ended is for the next page's engine to find.
    const b = track(await syncedDevice("b", server));
    b.sessionGone = true;
    const last = b.engine.sync();
    await Promise.resolve();
    b.engine.stop();
    await last;
    expect(b.signedOut).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    error.mockRestore();
  });

  it("says whether it caught up with the account", async () => {
    const a = track(await syncedDevice("a", server));
    expect(await a.engine.catchUp()).toBe(true);
    a.online = false;
    expect(await a.engine.catchUp()).toBe(false);
    a.online = true;
    // It has the account's schedules though its own couldn't be saved there.
    a.edit((t) => ({ ...t, plans: [planA] }));
    a.lose = ["request"];
    expect(await a.engine.catchUp()).toBe(true);
    expect(a.status()).toBe("offline");
    a.engine.stop();
    expect(await a.engine.catchUp()).toBe(false);
  });

  it("stops when the session is gone", async () => {
    const a = track(await syncedDevice("a", server));
    a.sessionGone = true;
    a.edit((t) => ({ ...t, plans: [planA] }));
    await a.settle();
    expect(a.signedOut).toBe(true);
    expect(a.status()).toBe("off");
  });

  it("flushes everything before a sign-out that removes plans", async () => {
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, plans: [planA] }));
    expect(await a.engine.flush()).toBe(true);
    expect(server.plans().has(planA.id)).toBe(true);
    a.online = false;
    a.editPlan(planA.id, { name: "Unsaved" });
    expect(await a.engine.flush()).toBe(false);
  });
});

describe("stopping", () => {
  it("writes nothing back to a device cleared while a pull was on its way", async () => {
    const other = track(await syncedDevice("other", server));
    other.edit((t) => ({ ...t, plans: [planA, planB] }));
    await other.settle();
    for (const signedInBefore of [true, false]) {
      const device = track(
        new Device("shared", server, {
          snapshot: {
            ...EMPTY_SNAPSHOT,
            userId: signedInBefore ? USER : null,
          },
        }),
      );
      const pull = server.pull.bind(server);
      let cleared: Promise<void> | undefined;
      vi.spyOn(server, "pull").mockImplementationOnce((input) => {
        const answer = pull(input);
        // "Sign out and remove plans from this device", before it arrives.
        device.engine.stop();
        cleared = device.storage.clearAll();
        return answer;
      });
      await device.engine.start();
      await cleared;
      expect(device.storage.snapshot).toEqual(EMPTY_SNAPSHOT);
      expect(device.applied).toEqual([]);
      expect(device.notices).toEqual([]);
    }
  });

  it("says nothing after it stops, even from a step already under way", async () => {
    // A sign-out (or a page going away) while a step is reading what's
    // left to save: "Saved" arriving after "off" is a stale word, and the
    // next page's engine read it as its own (boot.test's flake).
    const a = track(await syncedDevice("a", server));
    const read = a.storage.read;
    let entered = false;
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    a.storage.read = async () => {
      entered = true;
      await gate;
      return read();
    };
    const step = a.engine.sync();
    while (!entered) await vi.advanceTimersByTimeAsync(0);
    a.engine.stop();
    release();
    await step;
    expect(a.status()).toBe("off");
  });
});

describe("two tabs", () => {
  it("never push the same change twice", async () => {
    const lock = mutex();
    const storage = memorySyncStorage({ ...EMPTY_SNAPSHOT, userId: USER });
    const one = track(new Device("one", server, { storage, lock }));
    const two = track(new Device("two", server, { storage, lock }));
    await Promise.all([one.engine.start(), two.engine.start()]);
    one.edit((t) => ({ ...t, plans: [planA, planB] }));
    await Promise.all([
      one.engine.sync(),
      two.engine.sync(),
      one.engine.sync(),
      two.engine.sync(),
    ]);
    const pushed = server.calls.flatMap((c) =>
      c.kind === "push" ? c.input.docs.map((d) => d.id) : [],
    );
    expect(pushed.sort()).toEqual([planA.id, planB.id]);
    await one.settle();
    await two.settle();
    expect(server.calls.filter((c) => c.kind === "push")).toHaveLength(1);
  });
});

it("doesn't mark the settings doc for a plan edit", () => {
  expect(SETTINGS_DOC_KEY).toBe("settings");
});

describe("four-year docs", () => {
  const cs = aFourYear({
    id: "fouryear_cs_0001",
    name: "CS major",
    entries: [aFourYearEntry({ id: "entry_cmsc131", code: "CMSC131" })],
    grades: { entry_cmsc131: "A-" },
  });
  const editDoc = (d: Device, id: string, change: Partial<FourYearDoc>) =>
    d.edit((t) => ({
      ...t,
      fourYear: t.fourYear.map((doc) =>
        doc.id === id ? { ...doc, ...change } : doc,
      ),
    }));

  it("go up a second after an edit and reach the other device, grades and all", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, fourYear: [cs] }));
    await a.settle();
    expect(server.docs.get(`four-year:${cs.id}`)?.body).toEqual(cs);
    expect(a.flags[fourYearDocKey(cs.id)]).toEqual({
      rev: server.head,
      dirty: false,
      inFlight: false,
    });

    await b.engine.sync();
    expect(b.tables.fourYear).toEqual([cs]);
    expect(b.applied.at(-1)?.fourYear).toEqual([[cs.id, cs]]);

    editDoc(b, cs.id, { name: "CS and math" });
    await b.settle();
    await a.engine.sync();
    expect(a.tables.fourYear[0]?.name).toBe("CS and math");
  });

  it("delete with a tombstone, and a never-saved one needs no push", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, fourYear: [cs] }));
    await a.settle();
    await b.engine.sync();

    const draft = aFourYear({ id: "fouryear_draft_1", name: "Draft" });
    a.edit((t) => ({ ...t, fourYear: [...t.fourYear, draft] }));
    a.edit((t) => ({ ...t, fourYear: [] }));
    await a.settle();
    expect(server.docs.get(`four-year:${cs.id}`)?.body).toBeNull();
    expect(server.docs.has(`four-year:${draft.id}`)).toBe(false);
    expect(a.flags[fourYearDocKey(draft.id)]).toBeUndefined();

    await b.engine.sync();
    expect(b.tables.fourYear).toEqual([]);
    expect(b.applied.at(-1)?.fourYear).toEqual([[cs.id, null]]);
  });

  it("keep both on a conflict, as a copy named like a plan's", async () => {
    const a = track(await syncedDevice("a", server));
    const b = track(await syncedDevice("b", server));
    a.edit((t) => ({ ...t, fourYear: [cs] }));
    await a.settle();
    await b.engine.sync();

    b.online = false;
    editDoc(b, cs.id, { grades: {} });
    await b.settle();
    editDoc(a, cs.id, { firstTermId: "202508" });
    await a.settle();
    b.online = true;
    await b.engine.sync();

    expect(b.tables.fourYear.map((d) => d.name)).toEqual([
      "CS major",
      "CS major (copy)",
    ]);
    expect(b.tables.fourYear[0]?.firstTermId).toBe("202508");
    expect(b.tables.fourYear[1]?.grades).toEqual({});
    expect(b.notices).toContainEqual({
      kind: "conflict-copy",
      from: "CS major",
      to: "CS major (copy)",
    });
    const stored = [...server.docs.values()].filter(
      (d) => d.kind === "four-year" && d.body !== null,
    );
    expect(stored).toHaveLength(2);
    await a.engine.sync();
    expect(a.tables.fourYear).toEqual(b.tables.fourYear);
  });

  it("join the account at the first sign-in, and the toast counts them", async () => {
    const other = track(await syncedDevice("other", server));
    const theirs = aFourYear({ id: "fouryear_acct_01", name: "Econ" });
    other.edit((t) => ({ ...t, fourYear: [theirs] }));
    await other.settle();

    const untouched = aFourYear({ id: "fouryear_empty_1" });
    const a = track(
      new Device("a", server, {
        snapshot: {
          ...EMPTY_SNAPSHOT,
          tables: {
            ...EMPTY_SNAPSHOT.tables,
            plans: [planB],
            fourYear: [cs, untouched],
          },
        },
      }),
    );
    await a.engine.start();
    expect(a.tables.fourYear.map((d) => d.id).sort()).toEqual(
      [cs.id, theirs.id].sort(),
    );
    expect(server.docs.get(`four-year:${cs.id}`)?.body).toEqual(cs);
    expect(server.docs.has(`four-year:${untouched.id}`)).toBe(false);
    expect(a.notices).toEqual([
      {
        kind: "first-sign-in",
        reset: false,
        uploaded: 1,
        fromAccount: 0,
        // Plan opens the account's, not this device's (QA P4).
        fourYear: {
          uploaded: 1,
          fromAccount: 1,
          open: { id: theirs.id, name: "Econ" },
        },
        renamed: [],
        copies: [],
      },
    ]);
  });

  it("say when the account holds 20, and keep the new one here until one goes", async () => {
    for (let i = 0; i < SYNC_MAX_FOUR_YEAR_DOCS; i++) {
      const id = `fouryear_${String(i).padStart(4, "0")}_full`;
      server.push({
        docs: [
          {
            kind: "four-year",
            id,
            baseRev: 0,
            body: aFourYear({ id, name: `Plan ${i}` }),
          },
        ],
      });
    }
    const a = track(await syncedDevice("a", server));
    a.edit((t) => ({ ...t, fourYear: [...t.fourYear, cs] }));
    await a.settle();
    expect(server.docs.has(`four-year:${cs.id}`)).toBe(false);
    expect(a.tables.fourYear).toContainEqual(cs);
    expect(a.notices).toContainEqual({
      kind: "too-many-plans",
      doc: "four-year",
    });
    expect(a.status()).toBe("full-four-year");

    // Deleting one makes room, and the new one goes up with that push.
    a.edit((t) => ({
      ...t,
      fourYear: t.fourYear.filter((d) => d.id !== "fouryear_0000_full"),
    }));
    await a.settle();
    expect(server.docs.get(`four-year:${cs.id}`)?.body).toEqual(cs);
    expect(a.status()).toBe("saved");
  });

  it("go up when made on a signed-in device while no engine carried them", async () => {
    // Made on /plan before this engine carried four-year docs, or before it
    // loaded: in IndexedDB, with no flags, on a device that's in step.
    const snapshot: SyncSnapshot = {
      ...EMPTY_SNAPSHOT,
      userId: USER,
      tables: { ...EMPTY_SNAPSHOT.tables, fourYear: [cs] },
    };
    const a = track(new Device("a", server, { snapshot }));
    await a.engine.start();
    expect(server.docs.get(`four-year:${cs.id}`)?.body).toEqual(cs);
    expect(a.flags[fourYearDocKey(cs.id)]?.dirty).toBe(false);
    expect(await a.engine.flush()).toBe(true);
  });

  it("skip a doc from the account that doesn't read, and never log its grades", async () => {
    const a = track(await syncedDevice("a", server));
    const bad = { ...cs, id: "fouryear_bad_001", entries: "nope" };
    server.push({
      docs: [{ kind: "four-year", id: bad.id, baseRev: 0, body: bad }],
    });
    const logged: unknown[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (level) =>
        vi.spyOn(console, level).mockImplementation((...args) => {
          logged.push(...args);
        }),
    );
    try {
      await a.engine.sync();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(a.tables.fourYear).toEqual([]);
    expect(a.storage.snapshot.sync.cursor).toBe(server.head);
    expect(logged).toContain(bad.id);
    expect(JSON.stringify(logged)).not.toContain("A-");
  });
});
