import { FileText, LayoutGrid } from "lucide-react";
import { useState } from "react";
import { Mark } from "~/components/brand/mark";
import { defaultFirstTerm } from "~/core/four-year/terms";
import type { IsoDate } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { EmptyExample } from "~/ui/empty-example";
import { EmptyState } from "~/ui/empty-state";
import { createDocForImport, createDocForTemplates } from "./actions";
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
// whose first card is "Empty semesters" for laying it out yourself.
// Importing opens a plan on the Import view, and the import sets the first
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
  // Signed in, the plan syncs (V3 §2.4): "in this browser" would be wrong.
  const signedIn = useAccount((s) => s.status === "signed-in");
  return (
    <>
      <EmptyState
        headingLevel={1}
        mark={<Mark id="plan" size={40} />}
        title="Start your four-year plan"
        line={
          signedIn
            ? "Lay out every semester and watch your credits add up to 120, saved to your account."
            : "Lay out every semester and watch your credits add up to 120, saved in this browser with nothing to sign up for."
        }
        primary={{
          label: "Start from a sample",
          icon: <LayoutGrid aria-hidden="true" />,
          hint: "A major's courses by semester, or empty semesters to fill yourself",
          onClick: () => {
            createDocForTemplates(first);
            arriveWithDrawerUp();
            nav.go({ tab: "templates" });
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
            arriveWithDrawerUp();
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
