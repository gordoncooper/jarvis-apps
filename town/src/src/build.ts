// Bundles the page from this same source into a folder the server reads. The pod's init container
// runs it once at each start, so what's served is what's here, and nothing built is ever committed.
//   bun build.ts <folder>

import { mkdirSync } from "node:fs";
import { basename, join } from "node:path";

const here = import.meta.dir;

/** Writes the page into `out` and returns the names of its files. */
export async function buildPage(out: string, minify = true): Promise<string[]> {
  mkdirSync(out, { recursive: true });
  const made = await Bun.build({
    entrypoints: [join(here, "web/main.ts"), join(here, "web/style.css")], outdir: out, root: join(here, "web"), target: "browser", format: "esm", splitting: true, minify,
    loader: { ".woff2": "file" }, naming: { entry: "[name]-[hash].[ext]", chunk: "part-[hash].[ext]", asset: "[name]-[hash].[ext]" },
  });
  if (!made.success) throw new AggregateError(made.logs, "the page didn't build");
  const names = made.outputs.map((o) => basename(o.path));
  const named = (start: string, end: string) => names.find((n) => n.startsWith(start) && n.endsWith(end)) ?? "";
  const html = (await Bun.file(join(here, "web/index.html")).text()).replace("%css%", named("style-", ".css")).replace("%js%", named("main-", ".js"));
  await Bun.write(join(out, "index.html"), html);
  await Bun.write(join(out, "icon.svg"), Bun.file(join(here, "icon.svg")));
  // The licences of what's bundled go with it.
  const texts = await Promise.all(["vendor/three/LICENSE", "fonts/bevan.OFL.txt", "fonts/league-gothic.OFL.txt", "fonts/vollkorn.OFL.txt"].map((path) => Bun.file(join(here, "web", path)).text()));
  await Bun.write(join(out, "LICENSES.txt"), texts.join("\n\n----\n\n"));
  return [...names, "index.html", "icon.svg", "LICENSES.txt"];
}

if (import.meta.main) {
  const began = performance.now();
  const names = await buildPage(process.argv[2] ?? join(here, "../dist"));
  console.log(`the page: ${names.length} files in ${Math.round(performance.now() - began)} ms`);
}
