import { Mark } from "~/components/brand/mark";
import type { MarkId } from "~/lib/brand/marks";
import { PageSection } from "~/ui/page-section";
import { StartPage, type StartPageProps } from "~/ui/start-page";
import { type SignInFrom, useSignInAction } from "./sign-in-panel";

// What a product that needs an account shows while you're signed out
// (docs/PRODUCT-MODEL.md §4.4 rule 12): the start page every product's first
// visit is (`StartPage`), with Google's button as its action and, where
// there's more to know, a plain list ("Before you sign in").
//
// Google's button is drawn on a signed-out page only here and on /signin
// (`src/components/design-tokens.test.ts`). Schedule and Plan never need
// this: they work fully signed out (rule 29).

export type SignedOutPageProps = Pick<
  StartPageProps,
  "title" | "example" | "inCanvas"
> & {
  /** Whose page: its mark. */
  product: MarkId;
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
};

export function SignedOutPage({
  product,
  returnTo,
  from,
  before,
  footnote,
  ...page
}: SignedOutPageProps) {
  const signIn = useSignInAction(returnTo, from);
  return (
    <StartPage
      {...page}
      mark={<Mark id={product} size={40} />}
      primary={signIn}
    >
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
    </StartPage>
  );
}
