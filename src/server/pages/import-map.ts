// The page's import map (scripts/import-map.ts): which hashed file each built
// module's name means.

/**
 * `response` with the import map ahead of its first module. Some browsers
 * ignore a map that comes after a module or a module's preload, and the app
 * would be a blank page. React has an option for this (`importMap`), but the
 * router doesn't pass it on, and React lifts preloads above anything a
 * component draws in the head.
 *
 * It carries the render's nonce, like the app's own inline scripts.
 */
export function withImportMap(
  response: Response,
  map: string,
  nonce: string,
): Response {
  if (!map || !response.headers.get("Content-Type")?.startsWith("text/html"))
    return response;
  let placed = false;
  const place = {
    element(element: Element) {
      if (placed) return;
      placed = true;
      element.before(
        `<script type="importmap" nonce="${nonce}">${map}</script>`,
        { html: true },
      );
    },
  };
  return new HTMLRewriter()
    .on('link[rel="modulepreload"]', place)
    .on('script[type="module"]', place)
    .transform(response);
}
