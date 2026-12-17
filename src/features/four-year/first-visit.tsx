import { FileText, Plus } from "lucide-react";
import { useState } from "react";
import { Mark } from "~/components/brand/mark";
import { defaultFirstTerm } from "~/core/four-year/terms";
import type { IsoDate } from "~/core/schema";
import { EmptyExample } from "~/ui/empty-example";
import { EmptyState } from "~/ui/empty-state";
import { createDocForImport, createEmptyDoc } from "./actions";
import { ExamplePlan } from "./example-plan";
import { FirstTermSelect } from "./first-term-select";
import type { PlanNav } from "./model";
import {
  arriveWithDrawerUp,
  focusOnceShown,
  PLAN_SIDEBAR_ID,
} from "./workbench-store";

// The first visit (V3 §2.13): the kit's first-visit template, the same as
// every product's (docs/PRODUCT-MODEL.md §4.4 rule 11). Two ways in, a
// sample filled and the transcript outline beside it: equally reachable,
// not equally loud (rule 7). A sample opens a plan on the Samples view,
// whose first row is "Empty semesters" for laying it out yourself.
// Importing opens a plan on the Import page, and the import sets the first
// semester from the transcript. The one question both start from, when you
// started, sits above them; the picture of a plan sits below, in flow.

export function PlanFirstVisit({
  today,
  nav,
}: {
  today: IsoDate;
  nav: PlanNav;
}) {
  const [first, setFirst] = useState(() => defaultFirstTerm(today));
  return (
    <>
      <EmptyState
        headingLevel={1}
        mark={<Mark id="plan" size={40} />}
        title="Start your four-year plan"
        // What to do, not a pitch (PRODUCT-MODEL §4 rule 11; review, final
        // round: "watch your credits add up" read as a sales line).
        line="Start an empty plan, or import your transcript to fill in what you've taken."
        primary={{
          // Empty semesters, and Search to fill them: sample plans are gone
          // (the owner, Dec 9: "i'd rather you scrap it").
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
      <EmptyExample>
        <ExamplePlan first={first} />
      </EmptyExample>
    </>
  );
}
