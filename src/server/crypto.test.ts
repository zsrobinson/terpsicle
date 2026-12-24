import { beforeEach, describe, expect, it, vi } from "vitest";

describe("keyedHash", () => {
  beforeEach(() => vi.resetModules());

  /** A bucket holding the key, whose first read never comes back. */
  const bucketStuckOnce = () => {
    let reads = 0;
    const stored = { json: async () => ({ key: "k".repeat(43) }) };
    const get = vi.fn(() =>
      reads++ === 0 ? new Promise(() => {}) : Promise.resolve(stored),
    );
    return { bucket: { get } as unknown as R2Bucket, get };
  };

  it("doesn't wait on another request's read of the key", async () => {
    const { keyedHash } = await import("./crypto");
    const { bucket } = bucketStuckOnce();
    // Its visitor left mid-read, so it never settles.
    void keyedHash(bucket, "first");
    expect(await keyedHash(bucket, "second")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reads the key once it has it, no more", async () => {
    const { keyedHash } = await import("./crypto");
    const { bucket, get } = bucketStuckOnce();
    void keyedHash(bucket, "first");
    const once = await keyedHash(bucket, "same");
    expect(await keyedHash(bucket, "same")).toBe(once);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
