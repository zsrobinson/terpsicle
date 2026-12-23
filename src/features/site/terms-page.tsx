import { PLANETTERP_HOME, REPO_URL } from "~/core/schema";
import { PageHeader } from "~/ui/page-header";
import { PAGE_PROSE } from "~/ui/page-section";
import { ProductPage } from "~/ui/product-page";
import { WithTooltip } from "~/ui/tooltip";
import { ContactEmail } from "./contact-email";
import {
  LEGAL_UPDATED,
  LegalSection,
  ProseLink,
  ProseOutsideLink,
} from "./legal";

// `/terms`: how Terpsicle works and what to expect from it, in plain words
// (docs/decisions.md, "Privacy and terms: plain words, nothing to accept").
// The owner didn't want terms "we establish with our users", so nothing
// here asks anyone to agree, and no sign-in asks either: it's a footer
// link. Written from what's built; move LEGAL_UPDATED with any change in
// substance.

export function TermsPage() {
  return (
    <ProductPage width="text">
      <PageHeader
        size="reading"
        title="Terms of use"
        status={`Last updated ${LEGAL_UPDATED}`}
      />
      <article className="flex flex-col gap-8">
        <p className={PAGE_PROSE}>
          How Terpsicle works and what to expect from it, in plain words.
          There's nothing to sign or accept.
        </p>

        <LegalSection title="A student project, not UMD's">
          <p>
            Terpsicle is a free,{" "}
            <ProseOutsideLink
              href={REPO_URL}
              tooltip="Terpsicle's code on GitHub. Opens in a new tab."
            >
              open-source
            </ProseOutsideLink>{" "}
            project for University of Maryland students. It isn't run or
            endorsed by UMD and doesn't speak for it. Signing in with your UMD
            Google account only shows us you're a UMD student.
          </p>
        </LegalSection>

        <LegalSection title="Where the data comes from">
          <p>
            Sections, seats and course details come from Testudo, with seats
            checked every 5 minutes. Instructor ratings, reviews and grades come
            from{" "}
            <ProseOutsideLink
              href={PLANETTERP_HOME}
              tooltip="PlanetTerp, where the ratings, reviews and grades come from. Opens in a new tab."
            >
              PlanetTerp
            </ProseOutsideLink>
            , copied each night. Todo's deadlines come from your own ELMS
            calendar, if you connect it.
          </p>
          <p>
            Copies can be wrong or late, so check Testudo before you register
            and ELMS for what's due.
          </p>
        </LegalSection>

        <LegalSection title="No guarantees">
          <p>
            Terpsicle comes as it is, with no warranty. A seat alert can come
            late or not at all, and a schedule Generate builds or a four-year
            plan you make is a suggestion: your advisor and your degree audit
            have the final word. As far as the law allows, we aren't responsible
            for a missed registration or deadline, or for lost data. To keep
            your own copy, download your data from{" "}
            <ProseLink
              to="/settings/your-data"
              tooltip="Download your data, or delete your account"
            >
              Settings
            </ProseLink>
            .
          </p>
          <p>
            Terpsicle can change or stop at any time. When this page changes,
            the date at the top does too.
          </p>
        </LegalSection>

        <LegalSection title="Chat">
          <p>
            Chat shows your real name to your classmates, so treat it like
            class. No harassment, threats, hate, sexual content, spam, or other
            people's private details.
          </p>
          <p>
            An automatic filter checks every message and keeps the really nasty
            ones and spam from being posted; no person reviews them. To report a
            message, use its … menu: it's hidden for you right away, and from
            the room once several people report it, and nobody sees who reported
            it. A message that breaks these rules can be removed, and whoever
            wrote it kept from posting in Chat for a week.
          </p>
        </LegalSection>

        <LegalSection title="Your account and your data">
          <p>
            Schedule and Plan work without an account, and keep your schedules
            and plans in your browser. Under Your data in{" "}
            <ProseLink
              to="/settings/your-data"
              tooltip="Download your data, or delete your account"
            >
              Settings
            </ProseLink>
            , you can download everything as one file, or delete your account.
            Deleting signs you out everywhere and waits 7 days in case you
            change your mind; after that, your account and what's tied to it are
            gone.{" "}
            <ProseLink
              to="/privacy"
              tooltip="What Terpsicle keeps about you, and why"
            >
              Privacy
            </ProseLink>{" "}
            says what we keep and for how long.
          </p>
        </LegalSection>

        <LegalSection title="Contact">
          <p>Questions, a takedown request, or something posted about you:</p>
          <ContactEmail Tooltip={WithTooltip} />
        </LegalSection>
      </article>
    </ProductPage>
  );
}
