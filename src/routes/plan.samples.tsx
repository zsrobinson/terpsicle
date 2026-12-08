import { createFileRoute } from "@tanstack/react-router";
// Not the barrels: the route tree carries this schema to every page.
import { PlanSamplesSearchSchema } from "~/core/schema/plan-url";
import {
  SamplesFailed,
  SamplesView,
} from "~/features/four-year/template-panel";
import { ChunkLoadError } from "~/lib/chunk-load-error";

// Plan's Samples view (V3 §2.11): sample plans to start from, in the
// sidebar, in their own chunk; `?sample=` is the one picked, which the
// semesters preview. The loader brings the sample plans, so the
// rail's preload on intent fetches them too. They don't change while the
// page is open, so they stay loaded; Try again invalidates them. The loader
// stays in the route tree every page carries, so it imports them lazily, and
// loading is the router's default (a pending component isn't split out).
export const Route = createFileRoute("/plan/samples")({
  staticData: { planView: "templates" },
  validateSearch: PlanSamplesSearchSchema,
  loader: () =>
    import("~/features/four-year/template-files").then((m) => {
      // Vite's loader resolves a failed chunk to nothing once
      // load-recovery has taken the error.
      if (!m) throw new ChunkLoadError(new Error("empty module"));
      return m.loadTemplates();
    }),
  staleTime: Number.POSITIVE_INFINITY,
  errorComponent: SamplesFailed,
  component: Samples,
});

function Samples() {
  const navigate = Route.useNavigate();
  return (
    <SamplesView
      templates={Route.useLoaderData()}
      sample={Route.useSearch().sample}
      onPick={(sample) =>
        void navigate({
          search: (prev) => ({ ...prev, sample }),
          replace: true,
          // The way in's mark stays, so Back still leaves Samples.
          state: (prev) => prev,
        })
      }
    />
  );
}
