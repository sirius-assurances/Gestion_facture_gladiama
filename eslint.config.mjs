import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // set-state-in-effect (new React Compiler rule) flags setState inside an
  // effect body. Every hit in this codebase is an intentional mount-time sync:
  // an initial data fetch, or reading an external store (localStorage, GPS,
  // IndexedDB) after mount to stay SSR-safe — there is no cleaner alternative
  // without a data-fetching library. Keep it as a warning (visible, not
  // silenced) rather than a build-breaking error.
  {
    rules: {
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
