const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { PUBLIC_PAGES, buildBlog } = require("../scripts/blog-generator");

const root = path.resolve(__dirname, "..");
const origin = "https://eonarya.com";
const fileOf = (pathname) => pathname.endsWith("/") ? `${pathname}index.html`.slice(1) : pathname.slice(1);
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const uncommented = (html) => html.replace(/<!--[\s\S]*?-->/g, "");
const headOf = (html) => uncommented(html).match(/<head>([\s\S]*?)<\/head>/)[1];
const canonicals = (html) => [...headOf(html).matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
const alternates = (html) => [...headOf(html).matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]);
const locations = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

function htmlFiles(directory = root, base = "") {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${base}${entry.name}`;
    if (entry.isDirectory()) return entry.name.startsWith(".") || entry.name === "node_modules" ? [] : htmlFiles(path.join(directory, entry.name), `${relative}/`);
    return entry.name.endsWith(".html") ? [relative] : [];
  });
}

test("her açık sayfa kendini asıl adres gösterir ve iki dil karşılıklı bağlanır", () => {
  for (const [tr, en] of PUBLIC_PAGES) {
    for (const [language, pathname] of [["tr", tr], ["en", en]]) {
      const html = read(fileOf(pathname));
      assert.match(html, new RegExp(`<html lang="${language}">`), pathname);
      assert.deepEqual(canonicals(html), [`${origin}${pathname}`], pathname);
      assert.deepEqual(alternates(html), [["tr", `${origin}${tr}`], ["en", `${origin}${en}`]], pathname);
      assert.doesNotMatch(headOf(html), /name="robots"[^>]*noindex/, pathname);
    }
  }
});

test("dizine açık bütün sayfalar haritada, kapalı olanların hiçbiri haritada değil", () => {
  const listed = new Set(PUBLIC_PAGES.flatMap(([tr, en]) => [fileOf(tr), fileOf(en)]));
  // Yazı sayfaları yayın sırasında üretilir; haritadaki yerlerini blog-generator testi denetler.
  const pages = htmlFiles().filter((file) => !/^blog\/[^/]+\/index\.html$/.test(file));
  for (const file of pages) assert.equal(listed.has(file), !/name="robots"[^>]*noindex/.test(headOf(read(file))), file);
});

test("site haritası iki dildeki sayfaları birer kez içerir ve depodaki kopya üreticiyle aynıdır", async () => {
  const { files } = await buildBlog({ rows: [], outputDir: root, write: false });
  const expected = PUBLIC_PAGES.flatMap(([tr, en]) => [`${origin}${tr}`, `${origin}${en}`]);
  assert.deepEqual(locations(files.get("sitemap.xml")), expected);
  assert.deepEqual(locations(read("sitemap.xml")).filter((url) => !/\/blog\/[^/]+\/$/.test(url)), expected);
  assert.deepEqual(alternates(files.get("blog/index.html")), alternates(read("blog/index.html")));
});
