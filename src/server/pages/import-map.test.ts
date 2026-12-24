import { describe, expect, it } from "vitest";
import { withImportMap } from "./import-map";
import { inlineScriptHashes } from "./shared-pages";

const MAP = '{"imports":{"/assets/a-KEY.js":"/assets/a-HASH.js"}}';
const TAG = `<script type="importmap" nonce="n0">${MAP}</script>`;
const page = (head: string, type = "text/html; charset=utf-8") =>
  new Response(`<html><head>${head}</head><body></body></html>`, {
    headers: { "Content-Type": type },
  });
const drawn = (head: string, type?: string) =>
  withImportMap(page(head, type), MAP, "n0").text();

describe("the page's import map", () => {
  it("comes once, before the first module's preload", async () => {
    const css = '<link rel="stylesheet" href="/a.css">';
    const links = '<link rel="modulepreload" href="/a.js">'.repeat(2);
    const app = '<script type="module" src="/a.js"></script>';
    expect(await drawn(css + links + app)).toContain(
      `<head>${css}${TAG}${links}${app}</head>`,
    );
  });

  it("comes before the first module when nothing is preloaded", async () => {
    const app = '<script type="module">import("/a.js")</script>';
    expect(await drawn(app)).toContain(`<head>${TAG}${app}`);
  });

  it("leaves other answers, and a build with no map, as they are", async () => {
    const link = '<link rel="modulepreload" href="/a.js">';
    expect(await drawn(link, "text/plain")).not.toContain("importmap");
    expect(await withImportMap(page(link), "", "n0").text()).not.toContain(
      "importmap",
    );
  });

  it("is in a cached page's policy, by its hash", async () => {
    expect(await inlineScriptHashes(TAG, "n0")).toHaveLength(1);
  });
});
