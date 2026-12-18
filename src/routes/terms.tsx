import { createFileRoute } from "@tanstack/react-router";
import { TermsPage } from "~/features/site/terms-page";

// How Terpsicle works and what to expect from it, with nothing to accept.
// Google's OAuth consent screen links here too, beside `/privacy`.
export const Route = createFileRoute("/terms")({
  staticData: { column: "text" },
  head: () => ({
    meta: [
      { title: "Terms · Terpsicle" },
      {
        name: "description",
        content:
          "How Terpsicle works, in plain words: who runs it, where its data comes from, what it can't promise, Chat's rules and how to delete your data.",
      },
    ],
  }),
  component: TermsPage,
});
