import solidV2 from "eslint-plugin-solid/configs/v2";
import { defineConfig } from "oxlint";
import solid from "ultracite/oxlint/solid";
import vitest from "ultracite/oxlint/vitest";

import root from "../../oxlint.config.mts";

// Oxlint lints each file with its nearest config alone, so this extends the
// root config and repeats the properties that extends doesn't carry over.
// eslint-plugin-solid (v2, from the Solid template) stays authoritative for
// Solid-specific correctness; Ultracite covers the general rules.
export default defineConfig({
  env: root.env,
  extends: [root, solid, vitest],
  ignorePatterns: [
    ...root.ignorePatterns,
    "**/*.gen.*",
    "**/file-routes.d.ts",
    "dist",
  ],
  jsPlugins: ["eslint-plugin-solid"],
  overrides: [
    {
      // framework-mandated entry filenames, not our style choice
      files: ["src/Document.tsx", "src/App.tsx"],
      rules: { "unicorn/filename-case": "off" },
    },
  ],
  rules: solidV2.rules,
  settings: { ...root.settings, ...solidV2.settings },
});
