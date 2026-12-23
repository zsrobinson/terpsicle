import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BuildingsFileSchema,
  buildingsKey,
  GEO_MANIFEST_KEY,
  GeoManifestSchema,
} from "~/core/schema";
import { createMemoryBlobStore } from "./blob-store";
import { ARCGIS_BUILDINGS_URL, runBuildings } from "./buildings";
import { BUILDING_ROOMS_KEY } from "./catalog";
import { createHttpClient } from "./http";
import { readJson, silentLogger } from "./publish";

const read = (path: string) =>
  readFileSync(new URL(`./__fixtures__/${path}`, import.meta.url), "utf8");

describe("a building code the seed doesn't know", () => {
  /** Runs the job weekly with Testudo's popup answering each status in turn. */
  async function weeks(statuses: number[], roomFrom = 0) {
    const store = createMemoryBlobStore({});
    const found: boolean[] = [];
    for (const [week, status] of statuses.entries()) {
      await store.put(
        BUILDING_ROOMS_KEY,
        JSON.stringify({
          codes: {
            ZZZ: {
              room: week < roomFrom ? null : "2102",
              lastSeen: "2026-12-01T12:00:00.000Z",
            },
          },
        }),
      );
      await runBuildings({
        http: createHttpClient({
          fetch: async (url) =>
            String(url) === ARCGIS_BUILDINGS_URL
              ? new Response(read("buildings/building-all-search.json"))
              : new Response(read("soc/buildings/SHM-2102.html"), { status }),
          sleep: async () => {},
        }),
        store,
        now: new Date(Date.UTC(2026, 11, 7 + 7 * week, 6, 23)),
        log: silentLogger,
      });
      const geo = await readJson(store, GEO_MANIFEST_KEY, GeoManifestSchema);
      const file = await readJson(
        store,
        buildingsKey(geo?.buildings.hash ?? ""),
        BuildingsFileSchema,
      );
      found.push(file?.buildings.some((b) => b.code === "ZZZ") ?? false);
    }
    return found;
  }

  it("is looked up again the next week when Testudo was down", async () => {
    expect(await weeks([503, 200])).toEqual([false, true]);
  });

  it("is looked up as soon as a class there has a room", async () => {
    expect(await weeks([200, 200], 1)).toEqual([false, true]);
  });

  it("isn't asked about again for a month when Testudo doesn't know it", async () => {
    expect(await weeks([404, 200, 200, 200, 200, 200])).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });
});
