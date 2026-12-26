import { rm } from "node:fs/promises";
import { join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

// Standalone GitHub/Vercel build. Self-contained: the UI, dish images and
// printed-menu seed live under src/ in this folder, and the Muse
// server-action client is swapped for a localStorage-backed API (admin
// edits and uploaded images stay in the visitor's browser; see
// README.md). This folder alone is the repo root.
const root = import.meta.dir;
const outdir = join(root, "dist");

const aliasPlugin = {
  name: "hadrmout-standalone-aliases",
  setup(build: any) {
    build.onResolve({ filter: /^@hatch\/space-sdk\/client$/ }, () => ({
      path: join(root, "src/sdk-client-shim.tsx"),
    }));
    build.onResolve({ filter: /^@hatch\/space-sdk\/fields$/ }, () => ({
      path: join(root, "src/fields-shim.ts"),
    }));
  },
};

await rm(outdir, { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: [join(root, "index.html")],
  outdir,
  target: "browser",
  minify: true,
  publicPath: "/",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [aliasPlugin, tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("Standalone build failed");
}

// The service worker ships as a plain file at the site root.
await Bun.write(join(outdir, "sw.js"), Bun.file(join(root, "sw.js")));

console.log(`Standalone build ready: ${result.outputs.length} files in dist/`);
