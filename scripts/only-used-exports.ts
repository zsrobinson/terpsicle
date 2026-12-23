import type { Plugin } from "vite";

// PostHog's browser SDK, whose files we import one by one
// (src/lib/posthog-client.ts), is CommonJS: `var core_1 =
// require("@posthog/core")` brings all of that package, with its tracing,
// metrics, logs and flag evaluation, and a bundler can't leave any of it out.
//
// So each `require` of these packages asks for a small module instead, which
// re-exports just the names that file reads, from the package's ES modules.
// Nothing in those runs on import (only-used-exports.test.ts), so the rest
// goes unused and is dropped.

/** The packages, whose ES modules do nothing on import. */
export const PACKAGES = [
  "@posthog/core",
  "@posthog/core/surveys",
  "fflate",
] as const;

const PREFIX = "virtual:terpsicle/only-used/";

/** SDK files that `require` them. */
const SDK_FILE =
  /\/node_modules\/(?:posthog-js\/lib|@posthog\/browser-common\/dist)\/.*\.js$/;
const CORE_FILE = /\/node_modules\/@posthog\/core\/dist\/.*\.mjs$/;

/**
 * The names a CommonJS file reads from `source`, or null when it uses the
 * module in any way but `variable.name`, and so may need all of it.
 */
export function namesRead(code: string, source: string): string[] | null {
  const call = `require("${source}")`;
  const variables = [
    ...code.matchAll(/\b(?:var|const) (\w+) = (require\("[^"]+"\));/g),
  ]
    .filter((match) => match[2] === call)
    .map((match) => match[1]);
  if (
    variables.length === 0 ||
    code.split(call).length - 1 !== variables.length
  )
    return null;

  const names = new Set<string>();
  let bare = 0;
  for (const [, name] of code.matchAll(
    new RegExp(
      `(?<![\\w$.])(?:${variables.join("|")})(?![\\w$])(?:\\.(\\w+))?`,
      "g",
    ),
  )) {
    if (name) names.add(name);
    else bare += 1;
  }
  // A declaration is the one bare mention each variable has.
  return bare === variables.length && names.size > 0 ? [...names].sort() : null;
}

/** The file with each `require` of PACKAGES asking for only what it reads. */
export function requireOnlyUsed(code: string): string {
  return PACKAGES.reduce<string>((text, source) => {
    const names = namesRead(text, source);
    return names
      ? text.replaceAll(
          `require("${source}")`,
          () => `require("${PREFIX}${names.join(",")}/${source}")`,
        )
      : text;
  }, code);
}

/** Splits `a,b/the/rest` into its names and the rest. */
function parts(text: string): [names: string, rest: string] {
  const slash = text.indexOf("/");
  return [text.slice(0, slash), text.slice(slash + 1)];
}

/** For the browser's build. */
export function onlyUsedExports(): Plugin {
  return {
    name: "terpsicle:only-used-exports",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    resolveId: {
      filter: { id: new RegExp(`^${PREFIX}`) },
      // Found from the file that requires it: pnpm gives a virtual module no
      // packages of its own.
      async handler(id, importer) {
        const [names, source] = parts(id.slice(PREFIX.length));
        const found = await this.resolve(source, importer, {
          kind: "import-statement",
        });
        if (!found) this.error(`${source} isn't installed for ${importer}`);
        return `\0${PREFIX}${names}/${found.id}`;
      },
    },
    load: {
      // `\0` marks a virtual module, so no other plugin takes it for a file.
      filter: { id: /^\0virtual:terpsicle\/only-used\// },
      handler(id) {
        const [names, file] = parts(id.slice(PREFIX.length + 1));
        return `export { ${names.replaceAll(",", ", ")} } from ${JSON.stringify(file)};`;
      },
    },
    transform: {
      filter: { id: [SDK_FILE, CORE_FILE] },
      handler: (code, id) =>
        CORE_FILE.test(id)
          ? { code, map: null, moduleSideEffects: false }
          : { code: requireOnlyUsed(code), map: null },
    },
  };
}
