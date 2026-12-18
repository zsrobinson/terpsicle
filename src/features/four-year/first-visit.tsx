import { FileText, Plus } from "lucide-react";
import { useState } from "react";
import { Mark } from "~/components/brand/mark";
import { defaultFirstTerm } from "~/core/four-year/terms";
import type { IsoDate } from "~/core/schema";
import { EmptyState } from "~/ui/empty-state";
import { createDocForImport, createEmptyDoc } from "./actions";
import { FirstTermSelect } from "./first-term-select";
import type { PlanNav } from "./model";
import {
  arriveWithDrawerUp,
  focusOnceShown,
  PLAN_SIDEBAR_ID,
} from "./workbench-store";

// The first visit (V3 §2.13), one centered moment: a way in filled and a way
// in outlined beside it, under the one question both start from, when you
// started. Importing opens a plan on the Import page, and the import sets
// the first semester from the transcript.

export function PlanFirstVisit({
  today,
  nav,
}: {
  today: IsoDate;
  nav: PlanNav;
}) {
  const [first, setFirst] = useState(() => defaultFirstTerm(today));
  return (
    <EmptyState
      align="center"
      headingLevel={1}
      mark={<Mark id="plan" size={40} />}
      title="Start your four-year plan"
      line="Start an empty plan, or import your transcript to fill in what you've taken."
      primary={{
        label: "Start your plan",
        icon: <Plus aria-hidden="true" />,
        hint: "Empty semesters from your first, and Search to add courses",
        onClick: () => {
          createEmptyDoc(first);
          arriveWithDrawerUp();
          nav.go({ tab: "search" });
          focusOnceShown(PLAN_SIDEBAR_ID);
        },
      }}
      secondary={{
        label: "Import your transcript",
        icon: <FileText aria-hidden="true" />,
        hint: "Paste Testudo's Unofficial Transcript page. It's read in your browser and never sent to us.",
        onClick: () => {
          // Import puts focus in its paste box itself.
          createDocForImport(first);
          nav.go({ tab: "import" });
        },
      }}
    >
      <FirstTermSelect
        label="I started at UMD in"
        tooltip="Your first fall or spring at UMD"
        value={first}
        today={today}
        onChange={setFirst}
      />
    </EmptyState>
  );
}
