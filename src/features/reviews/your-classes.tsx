import { useEffect, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { type ClassTaken, classesTaken, type TookFrom } from "~/core/reviews";
import type { TermId } from "~/core/schema";
import { newYorkClock } from "~/core/todo/list";
import { readHomeLocal } from "~/features/home/local";
import { loadTerms, readerFor } from "./data";
import { useSignedIn } from "./level";
import { useReviews } from "./reviews-store";
import { useDemo } from "./site";

// What Reviews knows you took, from this device's plans (~/core/reviews/
// took.ts), and whether your own reviews have loaded.

const NO_TERMS: ReadonlySet<TermId> = new Set();

/**
 * The terms the Schedule of Classes still lists, the only ones whose
 * schedules say what you took; none when the terms file won't load.
 */
async function listedTerms(): Promise<ReadonlySet<TermId>> {
  try {
    const terms = await loadTerms(await readerFor(undefined));
    return new Set(terms.map((t) => t.id));
  } catch {
    return new Set();
  }
}

/**
 * Your classes from this device's plans; null until they're read. The demo
 * reads them too, and never makes one up: "You took it with…" is only ever
 * what your own plans say.
 */
export function useClassesTaken(): ClassTaken[] | null {
  const hasCourse = useDemo()?.hasCourse;
  const [taken, setTaken] = useState<ClassTaken[] | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const local = await readHomeLocal();
      // Only a schedule's classes ask which terms are listed.
      const listed = local.plans.length > 0 ? await listedTerms() : NO_TERMS;
      const all = classesTaken(local, newYorkClock(Date.now()).date, listed);
      const here = hasCourse
        ? await Promise.all(all.map((c) => hasCourse(c.course)))
        : null;
      if (live) setTaken(here ? all.filter((_, i) => here[i]) : all);
    })();
    return () => {
      live = false;
    };
  }, [hasCourse]);
  return taken;
}

/** Whether your reviews have loaded (signed out, there are none to load). */
export function useMineSettled(): boolean {
  const signedIn = useSignedIn();
  const status = useReviews((s) => s.mine.status);
  return signedIn === false || status === "ready" || status === "error";
}

/**
 * Where Reviews learned you took a class, with that product's mark
 * (docs/DESIGN.md §7.9): "From your schedule", "From your four-year plan".
 */
export function TookSource({
  from,
  className,
}: {
  from: TookFrom;
  className?: string;
}) {
  return (
    <IntegrationLabel product={from} className={className}>
      {from === "schedule" ? "From your schedule" : "From your four-year plan"}
    </IntegrationLabel>
  );
}
