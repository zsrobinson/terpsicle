import { MODERATION_POLICY } from "~/core/moderation";
import { PageHeader } from "~/ui/page-header";
import { PAGE_PROSE, PageSection } from "~/ui/page-section";
import { ReviewsFrame } from "./frame";

// /reviews/policy (V2 §1.1, §7.5): what reviews can say, how checks work,
// removal, and the honest line about what we store. The rules' words are
// MODERATION_POLICY's, the same the composer and moderators read.

export function ReviewsPolicyPage() {
  const policy = MODERATION_POLICY.review;
  return (
    <ReviewsFrame>
      <PageHeader size="reading" title={policy.title} status={policy.intro} />
      {policy.sections.map((section) => (
        <PageSection key={section.heading} size="prose" title={section.heading}>
          <ul className={`list-disc space-y-1 pl-6 ${PAGE_PROSE}`}>
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </PageSection>
      ))}
      <PageSection size="prose" title="How checks work">
        <div className={`flex flex-col gap-4 ${PAGE_PROSE}`}>
          <p>{policy.process}</p>
          <p>
            We never change a review's words. We post it, hold it for a person,
            or take the whole thing down. If a review is taken down or held, its
            author sees why on their reviews page.
          </p>
          <p>
            Anyone signed in can report a review. A few reports, or one about a
            threat or someone's personal information, hide it until a person
            looks. We pass credible threats to the University of Maryland Police
            (UMPD), without the author's account.
          </p>
        </div>
      </PageSection>
      <PageSection size="prose" title="Who wrote it">
        <p className={PAGE_PROSE}>
          We store which account wrote a review so you can edit or delete it and
          so limits work. We never show it to readers or moderators.
        </p>
      </PageSection>
      <PageSection size="prose" title="PlanetTerp">
        <p className={PAGE_PROSE}>
          Ratings, reviews and grades here include PlanetTerp's, each review
          marked as theirs. PlanetTerp checked those, not us: to have one taken
          down, ask PlanetTerp.
        </p>
      </PageSection>
      <p className="text-faint text-xs">
        Terpsicle isn't affiliated with the University of Maryland.
      </p>
    </ReviewsFrame>
  );
}
