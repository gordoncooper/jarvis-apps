// Bundles the page into dist/: hashed scripts, styles and fonts, and one index.html naming them.
//   node tools/build.mjs [--dev]   unminified with source maps
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(here, "dist");
const dev = process.argv.includes("--dev");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const made = await build({
  absWorkingDir: here, entryPoints: { main: "web/main.ts", style: "web/style.css" }, outdir: "dist", bundle: true, splitting: true, format: "esm", target: ["es2022", "safari16"],
  minify: !dev, sourcemap: dev ? "inline" : false, entryNames: "[name]-[hash]", chunkNames: "town-[hash]", assetNames: "[name]-[hash]", loader: { ".woff2": "file" }, metafile: true, legalComments: "none", logLevel: "warning",
});
const names = Object.keys(made.metafile.outputs).map((path) => basename(path));
const named = (start, end) => names.find((name) => name.startsWith(start) && name.endsWith(end));
writeFileSync(join(out, "index.html"), readFileSync(join(here, "web/index.html"), "utf8").replace("%css%", named("style-", ".css")).replace("%js%", named("main-", ".js")));
cpSync(join(here, "../icon.svg"), join(out, "icon.svg"));
// Licences of what's bundled travel with it.
const licence = (name, file) => `${name}\n${"=".repeat(name.length)}\n${readFileSync(join(here, "node_modules", name, file), "utf8").trim()}\n`;
writeFileSync(join(out, "LICENSES.txt"), [licence("three", "LICENSE"), ...["bevan", "league-gothic", "vollkorn"].map((f) => licence(`@fontsource/${f}`, "LICENSE"))].join("\n\n"));
console.log(names.join(" "));
