// Wraps src/cheatsheet.html (artifact body, no doctype) into a standalone dist/index.html
// that mirrors the skeleton the claude.ai Artifact host adds at publish time.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
// Each page: [source body, output path]. v2 is the UI preview, built beside the live page.
const PAGES = [["../src/cheatsheet.html", "../dist/index.html"], ["../src/cheatsheet-v2.html", "../dist/v2/index.html"]];
for (const [src, outPath] of PAGES) {
const body = readFileSync(new URL(src, import.meta.url), "utf8");
const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
</head><body>
${body}
</body></html>
`;
const out = new URL(outPath, import.meta.url);
mkdirSync(new URL("./", out), { recursive: true });
writeFileSync(out, html);
console.log("wrote " + outPath.slice(3));
}
