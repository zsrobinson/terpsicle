import { pickTerm } from "~/core/catalog/terms";
import type { PageRequestContext } from "~/core/routing/request-context";
import type { TermId } from "~/core/schema/primitives";
import {
  createDataReader,
  createDataSource,
  publishedSource,
} from "~/state/data-source";
import { clientConfig } from "./config";

// The term students are registering for (the newest active fall or spring,
// `pickTerm` with nothing remembered), read where a route's loader runs: on
// the server straight from the Worker's R2, in the browser from /data. Old
// course links land on it (routes/courses.$code.tsx).

/** The registering term's id; null when the term list can't be read. */
export async function registeringTermId(
  serverContext: PageRequestContext | undefined,
): Promise<TermId | null> {
  // Same-origin /data is this Worker's R2; mock mode and `pnpm dev` (whose
  // data comes from production) read as the browser does.
  const fromR2 =
    serverContext !== undefined &&
    clientConfig.dataSource === "live" &&
    clientConfig.dataBaseUrl.startsWith("/");
  try {
    const source = fromR2
      ? publishedSource(serverContext.published)
      : await createDataSource(clientConfig);
    const { terms } = await createDataReader(source).terms();
    return pickTerm(terms, null)?.id ?? null;
  } catch {
    // The link still opens the course, in the term the scheduler picks.
    return null;
  }
}
