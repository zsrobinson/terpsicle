import { ChunkLoadError } from "~/components/panel-load-boundary";
import {
  type FourYearTemplate,
  FourYearTemplateSchema,
} from "~/core/schema/four-year";

// The demo plan's template (docs/V3.md §2.11): hand-curated JSON in
// ./templates. Vite's glob makes each file its own chunk, loaded only for
// `/plan?demo=1`. One that doesn't validate is skipped and logged.

const FILES = import.meta.glob<unknown>("./templates/*.json", {
  import: "default",
});

/**
 * Every template, by name. The browser's module map caches each import,
 * so loading them again costs nothing.
 */
export async function loadTemplates(): Promise<readonly FourYearTemplate[]> {
  const all = await Promise.all(
    Object.entries(FILES).map(async ([path, load]) => {
      const json = await load();
      // Vite's loader resolves a failed chunk to nothing once
      // load-recovery has taken the error.
      if (json === undefined)
        throw new ChunkLoadError(new Error(`${path} didn't arrive`));
      const parsed = FourYearTemplateSchema.safeParse(json);
      if (parsed.success) return parsed.data;
      console.warn(
        `Skipped a template that doesn't validate: ${path}`,
        parsed.error,
      );
      return null;
    }),
  );
  return all
    .filter((t): t is FourYearTemplate => t !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}
