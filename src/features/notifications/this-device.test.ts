import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fromBase64url } from "~/core/push/bytes";
import { PUSH_ENDPOINT_KEY } from "~/lib/push-endpoint";
import { notificationsApi } from "~/server/fns/notifications";
import { keepPushHere, turnOffHere, turnOnHere } from "./this-device";

vi.mock("~/server/fns/notifications", () => ({
  notificationsApi: {
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    devices: vi.fn(),
  },
}));

const api = vi.mocked(notificationsApi);
const KEY =
  "BCaZdJdFpRKWBFQ3DgGmlr7qXSXYHrxL1ktLZ4D2K5obuJNbs_n3StLJluqcDpQ7JLHoJfcVyYTqNiqYkBfSZ8o";
const OTHER_KEY =
  "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";

function aSubscription(key: string, endpoint = "https://fcm.googleapis.com/x") {
  const bytes = fromBase64url(key);
  return {
    endpoint,
    options: { applicationServerKey: bytes?.buffer ?? null },
    toJSON: () => ({ endpoint, keys: { p256dh: KEY, auth: "a".repeat(22) } }),
    unsubscribe: vi.fn(async () => true),
  };
}

let current: ReturnType<typeof aSubscription> | null;
let permission: NotificationPermission;
const subscribe = vi.fn(
  async (options: { applicationServerKey: Uint8Array }) => {
    current = aSubscription(
      btoa(String.fromCharCode(...options.applicationServerKey))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, ""),
      "https://fcm.googleapis.com/new",
    );
    return current;
  },
);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  current = null;
  permission = "granted";
  api.subscribe.mockResolvedValue({ status: "ok" });
  api.unsubscribe.mockResolvedValue({ status: "ok" });
  const registration = {
    pushManager: { getSubscription: async () => current, subscribe },
  };
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", {
    permission: "default",
    requestPermission: async () => permission,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => registration },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("turnOnHere", () => {
  it("subscribes with the key and saves it with this device's label", async () => {
    expect(await turnOnHere(KEY)).toBe("on");
    expect(subscribe).toHaveBeenCalledOnce();
    expect(api.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: "https://fcm.googleapis.com/new" }),
    );
  });

  it("replaces a subscription made with another key (a rotated pair)", async () => {
    const old = aSubscription(OTHER_KEY);
    current = old;
    expect(await turnOnHere(KEY)).toBe("on");
    expect(old.unsubscribe).toHaveBeenCalledOnce();
    expect(subscribe).toHaveBeenCalledOnce();
  });

  it("reuses a subscription made with this key", async () => {
    current = aSubscription(KEY);
    expect(await turnOnHere(KEY)).toBe("on");
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("maps the permission answer, and asks nothing more when refused", async () => {
    permission = "denied";
    expect(await turnOnHere(KEY)).toBe("denied");
    permission = "default";
    expect(await turnOnHere(KEY)).toBe("dismissed");
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("drops the browser's subscription when the server won't use it", async () => {
    api.subscribe.mockResolvedValue({ status: "unsupported" });
    expect(await turnOnHere(KEY)).toBe("unsupported");
    expect(current?.unsubscribe).toHaveBeenCalledOnce();
    api.subscribe.mockResolvedValue({ status: "off" });
    expect(await turnOnHere(KEY)).toBe("off-here");
  });

  it("says failed, never throws, when the browser does", async () => {
    vi.stubGlobal("Notification", {
      permission: "default",
      requestPermission: async () => {
        throw new Error("insecure context");
      },
    });
    expect(await turnOnHere(KEY)).toBe("failed");
  });
});

describe("turnOffHere", () => {
  it("forgets it on the account, then in the browser", async () => {
    const sub = aSubscription(KEY);
    current = sub;
    await turnOffHere();
    expect(api.unsubscribe).toHaveBeenCalledWith({ endpoint: sub.endpoint });
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
  });

  it("does nothing without a subscription", async () => {
    await turnOffHere();
    expect(api.unsubscribe).not.toHaveBeenCalled();
  });

  it("forgets the one the account has when the browser has dropped it", async () => {
    localStorage.setItem(PUSH_ENDPOINT_KEY, "https://push/old");
    await turnOffHere();
    expect(api.unsubscribe).toHaveBeenCalledWith({
      endpoint: "https://push/old",
    });
    expect(localStorage.getItem(PUSH_ENDPOINT_KEY)).toBeNull();
  });
});

describe("keepPushHere, on a signed-in load", () => {
  const HERE = "https://fcm.googleapis.com/x";
  const BEFORE = "https://fcm.googleapis.com/before";
  /** The endpoints the account signed in now has, as the server knows them. */
  let account: Set<string>;

  beforeEach(() => {
    vi.stubGlobal("Notification", {
      permission: "granted",
      requestPermission: async () => {
        throw new Error("asked for permission without a press");
      },
    });
    account = new Set();
    api.devices.mockImplementation(async ({ endpoint }) => ({
      devices: [...account].map((e, i) => ({
        id: String(i),
        label: null,
        createdAt: "2026-10-01T15:00:00.000Z",
        lastSuccessAt: null,
        current: e === endpoint,
      })),
    }));
    api.subscribe.mockImplementation(async ({ endpoint }) => {
      account.add(endpoint);
      return { status: "ok" };
    });
    api.unsubscribe.mockImplementation(async ({ endpoint }) => {
      account.delete(endpoint);
      return { status: "ok" };
    });
  });

  it("leaves a device the account has alone", async () => {
    const sub = aSubscription(KEY);
    current = sub;
    account.add(HERE);
    expect(await keepPushHere(KEY)).toBe(false);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(localStorage.getItem(PUSH_ENDPOINT_KEY)).toBe(HERE);
  });

  it("saves the subscription the browser put in place of the account's", async () => {
    localStorage.setItem(PUSH_ENDPOINT_KEY, BEFORE);
    account.add(BEFORE);
    current = aSubscription(KEY);
    expect(await keepPushHere(KEY)).toBe(true);
    expect([...account]).toEqual([HERE]);
    expect(localStorage.getItem(PUSH_ENDPOINT_KEY)).toBe(HERE);
  });

  it("subscribes again when the browser dropped the account's", async () => {
    localStorage.setItem(PUSH_ENDPOINT_KEY, BEFORE);
    account.add(BEFORE);
    expect(await keepPushHere(KEY)).toBe(true);
    expect([...account]).toEqual(["https://fcm.googleapis.com/new"]);
  });

  it("replaces one made with an old key, which nothing we send now opens", async () => {
    localStorage.setItem(PUSH_ENDPOINT_KEY, HERE);
    current = aSubscription(OTHER_KEY);
    account = new Set([HERE]);
    expect(await keepPushHere(KEY)).toBe(true);
    expect([...account]).toEqual(["https://fcm.googleapis.com/new"]);
  });

  it("tries again on the next load when the new one didn't go through", async () => {
    current = aSubscription(OTHER_KEY);
    account = new Set([HERE]);
    subscribe.mockRejectedValueOnce(new Error("push service away"));
    expect(await keepPushHere(KEY)).toBe(false);
    current = null;
    expect(await keepPushHere(KEY)).toBe(true);
    expect([...account]).toEqual(["https://fcm.googleapis.com/new"]);
  });

  it("never subscribes a second account: the first's ends in this browser, so it can be asked", async () => {
    // The first account's session ran out, so nothing signed it out here.
    localStorage.setItem(PUSH_ENDPOINT_KEY, HERE);
    const sub = aSubscription(KEY);
    current = sub;
    expect(await keepPushHere(KEY)).toBe(false);
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(localStorage.getItem(PUSH_ENDPOINT_KEY)).toBeNull();
  });

  it("never subscribes a second account to what the browser replaced either", async () => {
    localStorage.setItem(PUSH_ENDPOINT_KEY, BEFORE);
    const sub = aSubscription(KEY);
    current = sub;
    expect(await keepPushHere(KEY)).toBe(false);
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it("doesn't turn on again what was turned off here", async () => {
    expect(await turnOnHere(KEY)).toBe("failed");
    vi.stubGlobal("Notification", {
      permission: "granted",
      requestPermission: async () => "granted",
    });
    expect(await turnOnHere(KEY)).toBe("on");
    // The browser wouldn't let go of it.
    current?.unsubscribe.mockRejectedValueOnce(new Error("no"));
    await turnOffHere();
    api.subscribe.mockClear();
    expect(await keepPushHere(KEY)).toBe(false);
    expect(current?.unsubscribe).toHaveBeenCalledTimes(2);
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(account.size).toBe(0);
  });

  it("doesn't turn on again a device removed from another one", async () => {
    localStorage.setItem(PUSH_ENDPOINT_KEY, HERE);
    current = aSubscription(KEY);
    expect(await keepPushHere(KEY)).toBe(false);
    expect(api.subscribe).not.toHaveBeenCalled();
    // The browser let go of it too: nothing left to ask about.
    current = null;
    api.devices.mockClear();
    expect(await keepPushHere(KEY)).toBe(false);
    expect(api.devices).not.toHaveBeenCalled();
  });

  it("gives way to a press while it asks", async () => {
    vi.stubGlobal("Notification", {
      permission: "granted",
      requestPermission: async () => "granted",
    });
    const sub = aSubscription(KEY);
    current = sub;
    let answer: (devices: { devices: [] }) => void = () => {};
    api.devices.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const keeping = keepPushHere(KEY);
    await vi.waitFor(() => expect(api.devices).toHaveBeenCalled());
    expect(await turnOnHere(KEY)).toBe("on");
    answer({ devices: [] });
    expect(await keeping).toBe(false);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it("gives way to another tab that settled it first", async () => {
    localStorage.setItem(PUSH_ENDPOINT_KEY, BEFORE);
    const sub = aSubscription(KEY);
    current = sub;
    // The other tab saves this one, and takes the old one off the account,
    // between this tab's two questions.
    api.devices.mockImplementationOnce(async () => {
      localStorage.setItem(PUSH_ENDPOINT_KEY, HERE);
      return { devices: [] };
    });
    expect(await keepPushHere(KEY)).toBe(false);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it("changes nothing when the server can't say", async () => {
    const sub = aSubscription(KEY);
    current = sub;
    api.devices.mockRejectedValue(new Error("offline"));
    await expect(keepPushHere(KEY)).rejects.toThrow("offline");
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it("asks nothing where notifications aren't allowed", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    current = aSubscription(KEY);
    expect(await keepPushHere(KEY)).toBe(false);
    expect(api.devices).not.toHaveBeenCalled();
  });
});
