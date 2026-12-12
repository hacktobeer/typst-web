import test from "node:test";
import assert from "node:assert/strict";
import { compileSvg, exportDocument, parseDiagnostics } from "../server/compile.mjs";

test("compiles a document to an SVG page", async () => {
  const result = await compileSvg("= Hello\nWorld $x^2$");
  assert.equal(result.pages.length, 1);
  assert.match(result.pages[0].svg, /^<svg /);
  assert.ok(result.pages[0].width > 0);
  assert.deepEqual(result.diagnostics, []);
});

test("returns diagnostics for invalid code", async () => {
  const result = await compileSvg("#undefined_fn()");
  assert.equal(result.pages.length, 0);
  assert.equal(result.diagnostics[0].severity, "error");
  assert.match(result.diagnostics[0].message, /unknown variable/);
  assert.equal(result.diagnostics[0].line, 1);
});

test("returns one page per pagebreak in order", async () => {
  const result = await compileSvg("= One\n#pagebreak()\n= Two");
  assert.equal(result.pages.length, 2);
});

test("parses short diagnostics", () => {
  const diagnostics = parseDiagnostics("main.typ:3:5: error: nope\nwarning: careful\n");
  assert.equal(diagnostics.length, 2);
  assert.deepEqual(diagnostics[0], { file: "main.typ", line: 3, column: 5, severity: "error", message: "nope" });
  assert.equal(diagnostics[1].severity, "warning");
});

test("exports a PDF", async () => {
  const pdf = await exportDocument("= Hello", "pdf");
  assert.equal(pdf.filename, "document.pdf");
  assert.equal(pdf.contentType, "application/pdf");
  assert.ok(pdf.data.subarray(0, 5).toString() === "%PDF-");
});

test("exports multiple PNG pages as a zip", async () => {
  const archive = await exportDocument("= One\n#pagebreak()\n= Two", "png");
  assert.equal(archive.contentType, "application/zip");
  assert.ok(archive.data.length > 0);
});

test("keeps reads inside the temporary project root", async () => {
  const result = await compileSvg('#read("/etc/passwd")');
  assert.equal(result.pages.length, 0);
  assert.ok(result.diagnostics.some((item) => /file not found|root/i.test(item.message)));
});

test("reports warnings without dropping the page", async () => {
  const result = await compileSvg('#set text(font: "DefinitelyNotAFont")\n= Hello');
  assert.equal(result.pages.length, 1);
  assert.equal(result.diagnostics[0].severity, "warning");
  assert.match(result.diagnostics[0].message, /unknown font family/);
});

test("rejects oversized sources", async () => {
  await assert.rejects(() => compileSvg("x".repeat(2 * 1024 * 1024 + 1)), /2 MB/);
});

test("exports a single SVG page", async () => {
  const svg = await exportDocument("= Hello", "svg");
  assert.equal(svg.contentType, "image/svg+xml");
  assert.match(svg.data.toString(), /^<svg /);
});

test("rejects unknown export formats", async () => {
  await assert.rejects(() => exportDocument("= Hello", "docx"), /Unsupported export format/);
});

test("omits unchanged page SVGs when a hash is known", async () => {
  const first = await compileSvg("= Hello");
  const hash = first.pages[0].hash;
  assert.ok(hash);
  const second = await compileSvg("= Hello", undefined, new Set([hash]));
  assert.equal(second.pages[0].hash, hash);
  assert.equal(second.pages[0].svg, undefined);
});

test("reports a missing compiler instead of an empty result", async () => {
  const previous = process.env.TYPST;
  process.env.TYPST = "typst-does-not-exist";
  try {
    const moduleUrl = `${new URL("../server/compile.mjs", import.meta.url).href}?missing=${Date.now()}`;
    const module = await import(moduleUrl);
    const result = await module.compileSvg("= Hello");
    assert.equal(result.pages.length, 0);
    assert.ok(result.diagnostics.some((item) => item.severity === "error" && /spawn|ENOENT|not found/i.test(item.message)));
  } finally {
    if (previous === undefined) delete process.env.TYPST;
    else process.env.TYPST = previous;
  }
});

test("an aborted compile stops without returning pages", async () => {
  const controller = new AbortController();
  controller.abort();
  const result = await compileSvg("= Hello", controller.signal);
  assert.equal(result.pages.length, 0);
});
