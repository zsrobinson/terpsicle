import { afterEach, describe, expect, it, vi } from "vitest";
import { exportPublicKey, generateKeyPair, toBase64url } from "~/core/push";
import { loadSealKeys } from "../security/seal";
import { TEST_VAPID_KEYS } from "./config";
import { resetPushCachesForTests, sendPush } from "./send";

// Keys kept for the isolate: a request reads one itself until it's kept, so
// one whose visitor left mid-import can't leave the others waiting for good.

/** The first import of a key like this never comes back. */
function stickOnce(algorithm: string) {
  const real = crypto.subtle.importKey.bind(crypto.subtle) as (
    ...args: unknown[]
  ) => Promise<CryptoKey>;
  let stuck = false;
  vi.spyOn(crypto.subtle, "importKey").mockImplementation(((
    ...args: unknown[]
  ) => {
    const asked = args[2] as string | { name: string };
    if (
      !stuck &&
      (typeof asked === "string" ? asked : asked.name) === algorithm
    ) {
      stuck = true;
      return new Promise(() => {});
    }
    return real(...args);
  }) as typeof crypto.subtle.importKey);
}

afterEach(() => vi.restoreAllMocks());

describe("keys kept between requests", () => {
  it("signs a push though another request's key import never finished", async () => {
    resetPushCachesForTests();
    const phone = await generateKeyPair("ECDH", true);
    const target = {
      endpoint: "https://fcm.googleapis.com/fcm/send/one",
      p256dh: toBase64url(await exportPublicKey(phone.publicKey)),
      auth: toBase64url(new Uint8Array(16)),
    };
    const send = () =>
      sendPush(
        {
          enabled: true,
          ...TEST_VAPID_KEYS,
          subject: "mailto:alerts@terpsicle.com",
          allowLocal: false,
        },
        target,
        {
          v: 1,
          type: "test",
          title: "Hi",
          body: "Hello",
          url: "/",
          tag: "test",
        },
        {
          ttl: 60,
          urgency: "high",
          now: new Date("2026-12-23T12:00:00.000Z"),
          fetch: async () => new Response(null, { status: 201 }),
        },
      );
    stickOnce("ECDSA");
    void send();
    // Long enough for the first to have asked for its key.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await send()).toEqual({ effect: "success", status: 201 });
  });

  it("opens sealed rows though another request's key import never finished", async () => {
    stickOnce("AES-GCM");
    const secrets = { key: toBase64url(new Uint8Array(32).fill(7)), id: "k1" };
    void loadSealKeys(secrets);
    expect((await loadSealKeys(secrets))?.current.id).toBe("k1");
  });
});
