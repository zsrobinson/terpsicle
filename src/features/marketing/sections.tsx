import { LazyTooltip } from "~/components/lazy-tooltip";
import { SCHEDULE_PATH } from "~/core/routing";
import { REPO_URL } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { Button } from "~/ui/button";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { AppLink } from "./app-link";
import { FACTS } from "./copy";

// After the story: the facts someone deciding whether to try it asks about
// (what it costs, whether it needs an account, where its data comes from,
// whether it can be checked), then the way in, once more.

export function FactsSection() {
  const signedIn = useAccount((s) => s.status === "signed-in");
  return (
    <section
      aria-labelledby="facts-title"
      className="mk-section border-hairline border-t"
    >
      <div className="mk-wrap flex flex-col gap-8">
        <h2 id="facts-title" className="mk-display mk-h2">
          {FACTS.title}
        </h2>
        <dl className="mk-facts">
          {FACTS.items.map((fact) => (
            <div key={fact.id} className="flex flex-col gap-2">
              <dt className="font-semibold">{fact.title}</dt>
              <dd className="mk-body text-muted">
                {signedIn && "signedIn" in fact ? fact.signedIn : fact.body}
                {fact.id === "code" ? (
                  <>
                    {" "}
                    <LazyTooltip label="Terpsicle's code on GitHub. Opens in a new tab.">
                      <a
                        href={REPO_URL}
                        {...OUTSIDE_TAB}
                        className="mk-link inline-flex items-center gap-0.5 text-fg"
                      >
                        Code on GitHub
                        <OutsideArrow />
                      </a>
                    </LazyTooltip>
                  </>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
        <div>
          {/* The hero's button is the page's one filled action (rule 7):
              this one says the same, in outline. */}
          <LazyTooltip label="No account needed">
            <Button
              variant="outline"
              className="mk-cta"
              render={<AppLink to={SCHEDULE_PATH} />}
            >
              View schedule
            </Button>
          </LazyTooltip>
        </div>
      </div>
    </section>
  );
}
