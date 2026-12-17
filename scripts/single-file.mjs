// Inlines the single-mode build into one HTML file that opens with a double-click (no server needed).
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const dir = "dist-single";
let html = readFileSync(join(dir, "index.html"), "utf8");
const assets = readdirSync(join(dir, "assets"));
const js = assets.filter((f) => f.endsWith(".js"));
if (js.length !== 1) throw new Error(`Expected one JavaScript file, found ${js.length}: ${js.join(", ")}`);

html = html.replace(/<script type="module" crossorigin src="\.\/assets\/([^"]+)"><\/script>/, (_, f) => {
  const code = readFileSync(join(dir, "assets", f), "utf8").replace(/<\/script/gi, "<\\/script");
  return `<script type="module">${code}</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/assets\/([^"]+)">/, (_, f) => `<style>${readFileSync(join(dir, "assets", f), "utf8")}</style>`);
if (/src="\.\/assets|href="\.\/assets/.test(html)) throw new Error("An asset was not inlined.");

mkdirSync("release", { recursive: true });
writeFileSync("release/ortho-analysis.html", html);
console.log(`release/ortho-analysis.html, ${(html.length / 1024).toFixed(0)} KB`);
