// `--url` names a deployment (https://terpsicle.com, a PR preview, localhost).
// Most scenarios drive the scheduler, which lives at /schedule: a fresh phone
// on / gets the marketing page. The rest name their own page.

/** The scheduler on the given deployment; a URL with its own path is kept. */
export function schedulerUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.pathname === "/") parsed.pathname = "/schedule";
  return parsed.href;
}

/** One of the deployment's pages, whatever page `url` itself names. */
export function pageUrl(url: string, path: string): string {
  return new URL(path, url).href;
}
