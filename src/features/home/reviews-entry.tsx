import { PLANETTERP_HOME } from "~/core/schema";
import { HomeNote, HomeSection } from "./section";

// Reviews' way in on a phone (docs/design/phone-parity.md, "Switch
// product"). The tab bar holds Home and four products, so Reviews, which
// lives in a course's details too, is a part of Home there: its title wears
// the mark and its link opens our pages, or PlanetTerp while ours are off.
// A desktop keeps Reviews among the family bar's tabs, so this is phone-only,
// and Home leaves it out when its own Reviews part is showing.

export function ReviewsEntry({ outside }: { outside: boolean }) {
  return (
    <div className="md:hidden">
      <HomeSection
        product="reviews"
        title="Reviews"
        to="/reviews"
        tooltip={
          outside
            ? "Reviews on PlanetTerp. Opens in a new tab."
            : "Reviews of courses and instructors"
        }
        outside={
          outside ? { href: PLANETTERP_HOME, label: "PlanetTerp" } : undefined
        }
      >
        <HomeNote>
          {outside
            ? "Ratings, reviews and grades for UMD courses and instructors, from PlanetTerp, not UMD."
            : "Ratings, reviews and grades for UMD courses and instructors."}
        </HomeNote>
      </HomeSection>
    </div>
  );
}
