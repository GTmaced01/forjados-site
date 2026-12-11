import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  {
    files: ["**/*.{js,jsx,ts,tsx,mjs}"],
    rules: {
      "@next/next/no-html-link-for-pages": "warn",
      "react-hooks/set-state-in-effect": "warn"
    }
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "supabase/functions/**"])
]);
