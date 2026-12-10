import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // PlayerContext keeps queue/index/playhead mirrors in refs on purpose:
    // YouTube callbacks and timers read them without stale closures, and
    // those callbacks legitimately write them (e.g. next/prev/seek).
    // React Compiler's immutability rule flags that pattern, so it is
    // disabled for this one file instead of rewriting playback logic.
    files: ["src/context/PlayerContext.tsx"],
    rules: {
      "react-hooks/immutability": "off",
    },
  },
  {
    rules: {
      // Effects that sync from an external store (sessionStorage, the user
      // agent, a fetch result) must set state once after mount; the React
      // Compiler treats that as an error, so keep it visible as a warn.
      "react-hooks/set-state-in-effect": "warn",
      // Artwork is deliberately plain <img>: URLs are hotlinked YouTube /
      // Google thumbnails that already go through the image-quality proxy,
      // and next/image optimization is not configured in this app.
      "@next/next/no-img-element": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Compiled TypeScript for the node:test suites is generated output.
    ".tmp-carousel/**",
    // Node test files use CommonJS require on purpose.
    "tests/**",
    // Local snapshot kept for reference only; the live app is src/**.
    "src-backup-1648/**",
    // Local tooling scripts, not part of the app bundle.
    ".opencode/**",
    "scripts/**",
  ]),
]);

export default eslintConfig;
