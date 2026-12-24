import { FileText, Plus } from "lucide-react";
import { useState } from "react";
import { Mark } from "~/components/brand/mark";
import { defaultFirstTerm } from "~/core/four-year/terms";
import type { IsoDate } from "~/core/schema";
import { COARSE_POINTER } from "~/hooks/use-media-query";
import { StartPage } from "~/ui/start-page";
import { createDocForImport, createEmptyDoc } from "./actions";
import { FirstTermSelect } from "./first-term-select";
import type { PlanNav } from "./model";
import { focusSearch } from "./search-focus";
import {
  arriveWithDrawerUp,
  focusOnceShown,
  PLAN_SIDEBAR_ID,
} from "./workbench-store";

// The first visit (V3 §2.13), on the page every product starts from: a way in
// filled and a way in outlined beside it, under the one question both start
// from, when you started. Importing opens a plan on the Import page, and the import sets
// the first semester from the transcript. The Worker draws it too, its
// controls waiting for the page's code (~/features/site/first-visit).

export function PlanFirstVisit({
  today,
  go,
}: {
  today: IsoDate;
  go: PlanNav["go"];
}) {
  const [first, setFirst] = useState(() => defaultFirstTerm(today));
  return (
    <StartPage
      mark={<Mark id="plan" size={40} />}
      title="Start your four-year plan"
      line="Lay out your semesters, or import the ones you've finished."
      primary={{
        label: "Start your plan",
        icon: <Plus aria-hidden="true" />,
        hint: "Empty semesters from your first, and Search to add courses",
        onClick: () => {
          createEmptyDoc(first);
          arriveWithDrawerUp();
          go({ tab: "search" });
          // Typing goes in the search box, not to the shortcuts. Not on a
          // phone, where it would bring the keyboard up.
          if (window.matchMedia(COARSE_POINTER).matches)
            focusOnceShown(PLAN_SIDEBAR_ID);
          else focusSearch();
        },
      }}
      secondary={{
        label: "Import your transcript",
        icon: <FileText aria-hidden="true" />,
        hint: "Paste Testudo's Unofficial Transcript page. It's read in your browser and never sent to us.",
        onClick: () => {
          // Import puts focus in its paste box itself.
          createDocForImport(first);
          go({ tab: "import" });
        },
      }}
      question={
        <FirstTermSelect
          label="I started at UMD in"
          tooltip="Your first fall or spring at UMD"
          value={first}
          today={today}
          onChange={setFirst}
        />
      }
    />
  );
}
