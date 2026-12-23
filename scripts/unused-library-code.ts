import type { Plugin } from "vite";

// Library code the browser downloads but can't reach, which a bundler can't
// tell: each rule cuts the one line that ties it in. A rule that no longer
// fits its library changes nothing but the size, and
// unused-library-code.test.ts fails, so an upgrade can't undo one quietly.

export interface Rule {
  /** The file to edit. */
  file: RegExp;
  why: string;
  edits: readonly { find: RegExp; replace: string }[];
}

export const RULES: readonly Rule[] = [
  {
    file: /\/zod\/v4\/classic\/schemas\.js$/,
    why: "every zod schema can print itself as JSON Schema; only the Worker does (the MCP server)",
    edits: [
      {
        find: /^\s*inst\._zod\.processJSONSchema = .*;$/gm,
        replace: "",
      },
      {
        find: /^import \{ createStandardJSONSchemaMethod, createToJSONSchemaMethod \} from "\.\.\/core\/to-json-schema\.js";$/gm,
        replace: `const noJsonSchema = () => () => {
  throw new Error("JSON Schema is left out of the browser's build (scripts/unused-library-code.ts)");
};
const createStandardJSONSchemaMethod = noJsonSchema;
const createToJSONSchemaMethod = noJsonSchema;`,
      },
    ],
  },
  {
    file: /\/@tanstack\/start-client-core\/dist\/esm\/client-rpc\/createClientRpc\.js$/,
    why: "we have no server functions (src/server/api/router.ts), and calling one takes a second serializer, seroval",
    edits: [
      {
        find: /^import \{ serverFnFetcher \} from "\.\/serverFnFetcher\.js";$/gm,
        replace: `const serverFnFetcher = () => {
  throw new Error("Server functions are left out of the browser's build (scripts/unused-library-code.ts)");
};`,
      },
    ],
  },
];

export function applyRule(rule: Rule, code: string): string {
  return rule.edits.reduce(
    (text, { find, replace }) => text.replace(find, () => replace),
    code,
  );
}

/** For the browser's builds, the page's and its workers'. */
export function unusedLibraryCode(): Plugin {
  return {
    name: "terpsicle:unused-library-code",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    transform: {
      filter: { id: RULES.map((rule) => rule.file) },
      handler(code, id) {
        const file = id.replace(/\?.*$/, "");
        const rule = RULES.find((r) => r.file.test(file));
        return rule && { code: applyRule(rule, code), map: null };
      },
    },
  };
}
