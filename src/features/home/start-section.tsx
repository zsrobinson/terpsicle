import { Link } from "@tanstack/react-router";
import { termLabel } from "~/core/catalog/terms";
import type { TermId } from "~/core/schema";
import { Button } from "~/ui/button";
import { ListRow, RowList } from "~/ui/list-row";
import { TermTag } from "~/ui/term-tag";
import { HOME_ROW, HomeSection, homeLinkClicked } from "./section";

/**
 * What Home leads with when there's no schedule to show: the term to build one
 * for, and the way to start it, the page's one filled button. On a phone the
 * button goes under the words.
 */
export function StartSection({
  termId,
  next,
}: {
  termId: TermId | null;
  /** It's the term you register for next: tagged so. */
  next: boolean;
}) {
  return (
    <HomeSection
      product="schedule"
      title={termId ? termLabel(termId) : "Your schedule"}
      tag={
        next ? <TermTag tag="next" className="ml-2 align-[2px]" /> : undefined
      }
      to="/schedule"
      tooltip="Plan your classes"
      // The row's button is the way to Schedule.
      link={false}
    >
      <RowList edge="column" glide={false}>
        <ListRow
          className={HOME_ROW}
          stack
          secondary="Add your classes and Home shows each day's, with the walks between them."
          trail={
            <Button
              render={
                <Link
                  to="/schedule"
                  search={termId ? { term: termId } : undefined}
                  onClick={() => homeLinkClicked("schedule")}
                />
              }
            >
              Build your schedule
            </Button>
          }
        >
          <span className="font-medium text-fg">No schedule yet</span>
        </ListRow>
      </RowList>
    </HomeSection>
  );
}
