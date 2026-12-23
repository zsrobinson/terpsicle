import { createFileRoute } from "@tanstack/react-router";
import { tabTitle } from "~/core/seo/tab-title";
import { ImportView } from "~/features/four-year/import-panel";

// Plan's Import page (V3 §2.10): paste a transcript, check it, add it. The
// paste stays in the page, never the URL.
export const Route = createFileRoute("/_app/plan/import")({
  staticData: { planView: "import", pending: "bar" },
  head: () => ({
    meta: [{ title: tabTitle("Import your transcript", "Plan") }],
  }),
  component: ImportView,
});
