// A line in the browser's console for whoever opens it: what Terpsicle is,
// and where to go next. `info`, plain text, once a page load.

let said = false;

/** Says hello, once (the root layout's first effect, so never on the server). */
export function sayHello(): void {
  if (said) return;
  said = true;
  console.info(
    `Hi, fellow inspector of elements. Terpsicle is a free, open-source set of planning tools for UMD students. Feedback is in the top bar, and your AI agent can use Terpsicle too: ${window.location.origin}/agents`,
  );
}
