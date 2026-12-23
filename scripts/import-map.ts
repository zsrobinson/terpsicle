import type { Plugin } from "vite";

// Built files name each other by a stable name, and the page's import map
// (Vite's `build.chunkImportMap`) says which hashed file each name means. So a
// change renames the files it's in, not every file that leads to them: without
// the map one changed line renamed nearly the whole app, and each deploy sent
// returning visitors all of it again.
//
// Vite writes the map as a file for its own HTML. Our HTML comes from the
// Worker, so this hands the map to the Worker's build instead, which puts it
// in each page (src/server/pages/import-map.ts). The client builds first; the
// Worker (the "ssr" environment) after it.

export const IMPORT_MAP_MODULE = "virtual:terpsicle/import-map";
const RESOLVED = `\0${IMPORT_MAP_MODULE}`;
/** Where Vite puts the map in the client's build. */
const FILE = "importmap.json";

/** The map's text as the page carries it: nothing in it can end its script. */
export function importMapText(source: string | Uint8Array): string {
  const json =
    typeof source === "string" ? source : new TextDecoder().decode(source);
  return json.replaceAll("<", "\\u003c");
}

export function importMap(): Plugin {
  // Empty in dev, whose modules aren't built.
  let text = "";
  return {
    name: "terpsicle:import-map",
    resolveId(id) {
      return id === IMPORT_MAP_MODULE ? RESOLVED : undefined;
    },
    load(id) {
      return id === RESOLVED
        ? `export const IMPORT_MAP = ${JSON.stringify(text)};\n`
        : undefined;
    },
    generateBundle: {
      // After Vite's own last changes to the map.
      order: "post",
      handler(_options, bundle) {
        if (this.environment.name !== "client") return;
        const file = bundle[FILE];
        // Without the map no file finds the next, and the app is a blank page.
        if (file?.type !== "asset")
          this.error(`The client build made no ${FILE}.`);
        text = importMapText(file.source);
        delete bundle[FILE];
      },
    },
  };
}
