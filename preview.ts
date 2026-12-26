import { join, normalize } from "node:path";

const root = join(import.meta.dir, "dist");
const port = Number(process.env.PORT ?? 4173);

Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = decodeURIComponent(url.pathname);
    const relative = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    const file = Bun.file(join(root, relative === "/" ? "index.html" : relative));
    if (await file.exists()) return new Response(file);
    return new Response(Bun.file(join(root, "index.html")), {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  },
});

console.log(`Hadramout Antar standalone preview: http://localhost:${port}/`);
console.log(`Admin: http://localhost:${port}/?admin=1`);
