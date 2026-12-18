import { cn } from "cn";
import type { ReactNode } from "react";
import { Mark } from "~/components/brand/mark";
import type { MarkId } from "~/lib/brand/marks";
import { EmptyExample } from "~/ui/empty-example";
import { EmptyState } from "~/ui/empty-state";
import { PageSection } from "~/ui/page-section";
import { PAGE_WIDTH, PageFooter, ProductPage } from "~/ui/product-page";
import { type SignInFrom, useSignInAction } from "./sign-in-panel";

// What a product that needs an account shows while you're signed out
// (docs/PRODUCT-MODEL.md §4.4 rule 12), one template in every product:
// the product's mark, a page title naming what you get, one sentence, Google's
// button, then an optional plain list ("Before you sign in") and an optional
// example below it in flow. The app's column, as every product's start
// page has (Plan's, Todo's, Reviews'), so a product's start sits at one x
// whichever you open (Chat's sat 200px right of Plan's at 1280px; review
// round 10); its words keep to the reading width inside it, and an example
// takes the whole column. Read like a page, so it has the footer.
//
// Google's button is drawn on a signed-out page only here and on /signin
// (`src/components/design-tokens.test.ts`). Schedule and Plan never need
// this: they work fully signed out (rule 29).

export type SignedOutPageProps = {
  /** The product's mark, at 40px. */
  product: MarkId;
  /** What you get by signing in ("Chat rooms for your classes"). */
  title: string;
  /** One sentence. */
  line: string;
  /** Where sign-in comes back to: this page. */
  returnTo: string;
  /** Who started the sign-in, for analytics. */
  from: SignInFrom;
  /** A few plain facts to read before signing in. */
  before?: readonly string[];
  /** A last muted line under the list ("Schedule works without an account."). */
  footnote?: string;
  /** What the page will hold, drawn under "Example". */
  example?: ReactNode;
  /**
   * In a workbench's canvas, which is already the page's `main` (Todo's,
   * which keeps one frame as the account arrives): the page scrolls inside it.
   */
  inCanvas?: boolean;
};

export function SignedOutPage({
  product,
  title,
  line,
  returnTo,
  from,
  before,
  footnote,
  example,
  inCanvas = false,
}: SignedOutPageProps) {
  const signIn = useSignInAction(returnTo, from);
  const content = (
    <>
      <div
        className={cn("mx-auto flex w-full flex-col gap-8", PAGE_WIDTH.reading)}
      >
        <EmptyState
          headingLevel={1}
          mark={<Mark id={product} size={40} />}
          title={title}
          line={line}
          primary={signIn}
        />
        {before && before.length > 0 ? (
          <PageSection title="Before you sign in">
            <ul className="flex list-disc flex-col gap-2 pl-4 text-muted">
              {before.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            {footnote ? <p className="text-muted text-xs">{footnote}</p> : null}
          </PageSection>
        ) : null}
      </div>
      {example ? <EmptyExample>{example}</EmptyExample> : null}
    </>
  );
  const width = "app";
  if (!inCanvas)
    return (
      <ProductPage width={width} footer className="gap-8 pt-6">
        {content}
      </ProductPage>
    );
  return (
    <div className="scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div
        className={cn(
          "mx-auto flex w-full flex-1 flex-col gap-8 px-4 pt-6 pb-8",
          PAGE_WIDTH[width],
        )}
      >
        {content}
      </div>
      <PageFooter className={PAGE_WIDTH[width]} />
    </div>
  );
}
