import type { CatalogIndex } from "~/core/catalog";
import type { Course, Manifest, TermId } from "~/core/schema";
import { coursesSoFar, onDeptLoaded } from "./catalog-store";
import {
  loadSearchEngine,
  type ReadySearch,
  type SearchEngine,
  type StartedIndex,
  useSearchIndex,
} from "./search-engine";

// A term's search index, over the shared engine (./search-engine). Apart from
// it because this reads the scheduler's catalog, which Plan doesn't load.

/** A term's courses, as the index reads them. */
const termDocs = (engine: SearchEngine, index: CatalogIndex) =>
  [...index.courses.values()].map((course) =>
    engine.courseSearchDoc(course, index.deptNames),
  );

/**
 * A term's index begun while the term loads, in the order it'll be built in,
 * so what's left when the last department lands is short. On a slow phone the
 * whole of it took a second, after a download the processor sat out.
 */
interface Begun {
  mini: StartedIndex;
  /** What's in it, in order. */
  courses: Course[];
}
const begunTerms = new Map<TermId, Begun>();

/** How many courses go in at a time: a few milliseconds on a slow phone. */
const IDLE_STEP = 50;

/** Runs `work` when nothing else wants the page: a tap, or what's arriving. */
const whenIdle = (work: () => void) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(work);
  else setTimeout(work, 100);
};

/** Indexes a term's departments as they load, until stopped. */
export function indexWhileLoading({
  termId,
  departments,
}: Manifest): () => void {
  const deptNames = new Map(departments.map((d) => [d.code, d.name]));
  let stopped = false;
  let waiting = false;
  const next = () => {
    if (waiting || stopped) return;
    waiting = true;
    whenIdle(() => {
      // Such as a department published again since, whose courses no longer
      // line up with what's in: the whole term is indexed at the end instead.
      step().catch((error: unknown) => {
        stopped = true;
        console.error(error);
      });
    });
  };
  const step = async () => {
    const engine = await loadSearchEngine();
    waiting = false;
    if (stopped) return;
    const begun = begunTerms.get(termId) ?? {
      mini: engine.emptyIndex(),
      courses: [],
    };
    begunTerms.set(termId, begun);
    const from = begun.courses.length;
    const more = coursesSoFar(termId).slice(from, from + IDLE_STEP);
    if (more.length === 0) return;
    begun.mini.addAll(
      more.map((course) => engine.courseSearchDoc(course, deptNames)),
    );
    begun.courses.push(...more);
    next();
  };
  const stop = onDeptLoaded((loaded) => {
    if (loaded === termId) next();
  });
  next();
  return () => {
    stopped = true;
    stop();
  };
}

/** The index begun for `index`'s term, if what's in it is still its start. */
export function takeBegun(index: CatalogIndex): StartedIndex | undefined {
  const begun = begunTerms.get(index.termId);
  begunTerms.delete(index.termId);
  // Only some of a step's courses went in.
  if (begun?.mini.documentCount !== begun?.courses.length) return undefined;
  const courses = index.courses.values();
  return begun?.courses.every((course) => courses.next().value === course)
    ? begun.mini
    : undefined;
}

/**
 * A term's index. Pass the catalog's only once the whole term is in: each
 * department that arrives makes another, and would build this again.
 */
export function useTermSearchIndex(
  index: CatalogIndex | null | undefined,
): ReadySearch | null {
  return useSearchIndex(index, termDocs, index?.termId, takeBegun);
}

/**
 * The index of a term that isn't all in yet: `index` while it's still short,
 * then its last one until the whole term's is built. Kept apart from the whole
 * term's, which must never answer with less than the term.
 */
export function usePartTermSearchIndex(
  index: CatalogIndex | null | undefined,
): ReadySearch | null {
  return useSearchIndex(index, termDocs, index ? `${index.termId} part` : "");
}
