import { createFileRoute } from "@tanstack/react-router";
import { tabTitle } from "~/core/seo/tab-title";
import { PrivacyPage } from "~/features/site/privacy-page";

// Google's OAuth consent screen links here, and checks that it loads.
export const Route = createFileRoute("/_app/privacy")({
  staticData: { column: "text" },
  head: () => ({
    meta: [
      { title: tabTitle("Privacy") },
      {
        name: "description",
        content:
          "What Terpsicle keeps about you, why, who else touches it, how long we keep it and how to delete it.",
      },
    ],
  }),
  component: PrivacyPage,
});
