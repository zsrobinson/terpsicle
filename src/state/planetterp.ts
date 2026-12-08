import { useQuery } from "@tanstack/react-query";
import type { DeptCode, PlanetTerpDept, PlanetTerpSource } from "~/core/schema";
import {
  planetTerpDeptQuery,
  planetTerpEntry,
  planetTerpManifestQuery,
} from "./query/catalog";
import { usePublishedSource } from "./query/published";

// A department's PlanetTerp file, read through the query cache and nothing
// else: Schedule's course details and Four-year's both read it, and
// Four-year loads none of the scheduler's stores (scripts/check-bundle.ts).

/** PlanetTerp's manifest; `load` false only reads what's already loaded. */
export function usePlanetTerpManifest(load: boolean) {
  const source = usePublishedSource((s) => s.source);
  const manifest = useQuery({
    ...planetTerpManifestQuery(source),
    enabled: load,
  });
  return { source, manifest };
}

/**
 * A department's PlanetTerp file: instructors (by slug), the Testudo name →
 * slug join (`names`, keyed by `instructorNameKey`), and grades per course.
 * `source` says how current PlanetTerp is (null until its manifest loads);
 * `state: "error"` means the file didn't load, which isn't "no data".
 * `retry` asks again (the manifest if that's what failed).
 */
export function useInstructors(dept: DeptCode | null): {
  data: PlanetTerpDept | null;
  state: "loading" | "ready" | "error" | "idle";
  source: PlanetTerpSource | null;
  retry: () => void;
} {
  const { source, manifest } = usePlanetTerpManifest(dept !== null);
  const entry = dept ? planetTerpEntry(manifest.data, dept) : undefined;
  // A file the server deleted asks for the manifest again before it fails
  // (`planetTerpDeptQuery`), so until then it's loading, never an error.
  const file = useQuery(planetTerpDeptQuery(source, entry));
  const state: "loading" | "ready" | "error" | "idle" =
    !dept || !source
      ? "idle"
      : manifest.data === undefined
        ? manifest.isError
          ? "error"
          : "loading"
        : !entry || file.data
          ? "ready"
          : file.isError
            ? "error"
            : "loading";
  return {
    data: entry ? (file.data ?? null) : null,
    state,
    source: manifest.data?.source ?? null,
    retry: () =>
      void (manifest.data === undefined ? manifest.refetch() : file.refetch()),
  };
}
