import { productAt, tabBarAt } from "~/core/routing";

// Offline, an address with no kept page of its own (one reached by a tap, so
// never loaded as a page) opens on another's: the service worker hands over
// the last page it kept, since each starts the same app
// (src/server/service-worker.ts). React then draws the right page, but leaves
// two things as that HTML had them, because hydration never corrects an
// attribute: the product <html> is colored for, and which of the phone's tabs
// is current. The server says which page it drew, in the router's own data
// (src/router.tsx), and these put both right.

let elsewhere = false;

/** Whether the tab bar in this page's HTML was drawn for another place. */
export function tabBarServedElsewhere(): boolean {
  return elsewhere;
}

/** Notes the page the HTML was drawn for, before React hydrates it. */
export function noteServedPage(served: string, here: string): void {
  elsewhere = tabBarAt(served)?.current !== tabBarAt(here)?.current;
  if (productAt(served) === productAt(here)) return;
  const product = productAt(here);
  if (product) document.documentElement.dataset.product = product;
  else delete document.documentElement.dataset.product;
}
