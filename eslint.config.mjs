import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Static export: Postgres drivers are Node-only tooling — never bundle
  // them into client code (docs/PEAKOK_DATABASE_AND_DRIZZLE_SCHEMA.md §1).
  {
    files: ["app/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}", "src/game/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["drizzle-orm", "drizzle-orm/*", "postgres", "postgres/*"],
              message:
                "Postgres drivers are Node-only. Client data access goes through the Supabase Data API (utils/supabase/client.ts).",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Test/build artifacts:
    "test-results/**",
    "playwright-report/**",
    "blob-report/**",
    "coverage/**",
    ".playwright-mcp/**",
    "graphify-out/**",
    ".codegraph/**",
    // Generated esbuild bundle for the rooms-api edge function:
    "supabase/functions/rooms-api/mp-engine.js",
  ]),
]);

export default eslintConfig;
