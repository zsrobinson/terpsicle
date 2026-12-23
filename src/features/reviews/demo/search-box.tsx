import { SearchBox } from "../search-box";
import type { SearchBoxProps } from "../search-words";
import { ReviewsDemoProvider } from "./provider";

/**
 * Reviews' search over the demo's data, its results' links staying in the
 * demo. The bar's search is drawn above the page (~/features/site/app-frame),
 * so it's outside the page's own provider.
 */
export function DemoSearchBox(props: SearchBoxProps) {
  return (
    <ReviewsDemoProvider>
      <SearchBox {...props} />
    </ReviewsDemoProvider>
  );
}
