import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync } from "fflate";

const TYPST = process.env.TYPST || "typst";
const MAX_SOURCE = 2 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

const ANSI = /\x1b\[[0-9;]*m/g;

function run(args, cwd, timeout = TIMEOUT_MS) {
  return new Promise((resolve) => {
    const child = spawn(TYPST, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeout);

    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + String(error), timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

export function parseDiagnostics(stderr) {
  const diagnostics = [];
  for (const raw of stderr.replace(ANSI, "").split("\n")) {
    const line = raw.trimEnd();
    if (!line) continue;
    const located = /^(.*):(\d+):(\d+): (error|warning): (.*)$/.exec(line);
    if (located) {
      diagnostics.push({
        file: located[1],
        line: Number(located[2]),
        column: Number(located[3]),
        severity: located[4],
        message: located[5],
      });
      continue;
    }
    const global = /^(error|warning): (.*)$/.exec(line);
    if (global) {
      diagnostics.push({ file: "main.typ", line: 1, column: 1, severity: global[1], message: global[2] });
    }
  }
  return diagnostics;
}

function parseSize(svg) {
  const match = /viewBox="[-\d.]+ [-\d.]+ ([-\d.]+) ([-\d.]+)"/.exec(svg);
  return match ? { width: Number(match[1]), height: Number(match[2]) } : { width: 595.28, height: 841.89 };
}

async function withWorkspace(source, fn) {
  if (typeof source !== "string" || source.length > MAX_SOURCE) {
    throw new Error("Source must be a string smaller than 2 MB.");
  }
  const dir = await mkdtemp(path.join(tmpdir(), "typst-web-"));
  try {
    await writeFile(path.join(dir, "main.typ"), source, "utf8");
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function pageNumber(file) {
  const match = /(\d+)/.exec(file);
  return match ? Number(match[1]) : 0;
}

export async function compileSvg(source) {
  const started = performance.now();
  return withWorkspace(source, async (dir) => {
    const result = await run(
      ["compile", "--diagnostic-format", "short", "--root", dir, "main.typ", "page-{0p}.svg"],
      dir,
    );
    const diagnostics = parseDiagnostics(result.stderr);
    if (result.timedOut) diagnostics.push({ file: "main.typ", line: 1, column: 1, severity: "error", message: "Compilation timed out." });

    const files = (await readdir(dir)).filter((name) => /^page-\d+\.svg$/.test(name));
    files.sort((a, b) => pageNumber(a) - pageNumber(b));
    const pages = [];
    for (const file of files) {
      const svg = await readFile(path.join(dir, file), "utf8");
      pages.push({ svg, ...parseSize(svg) });
    }
    return { pages, diagnostics, elapsedMs: Math.round(performance.now() - started) };
  });
}

export async function exportDocument(source, format) {
  if (!["pdf", "png", "svg"].includes(format)) throw new Error("Unsupported export format.");
  return withWorkspace(source, async (dir) => {
    const pattern = format === "pdf" ? "document.pdf" : `page-{0p}.${format}`;
    const args = ["compile", "--diagnostic-format", "short", "--root", dir];
    if (format === "png") args.push("--ppi", "144");
    args.push("main.typ", pattern);

    const result = await run(args, dir);
    const diagnostics = parseDiagnostics(result.stderr);
    if (result.code !== 0 || result.timedOut) {
      const error = new Error(diagnostics.find((item) => item.severity === "error")?.message || "Export failed.");
      error.diagnostics = diagnostics;
      throw error;
    }

    if (format === "pdf") {
      return {
        data: await readFile(path.join(dir, "document.pdf")),
        filename: "document.pdf",
        contentType: "application/pdf",
      };
    }

    const files = (await readdir(dir)).filter((name) => new RegExp(`^page-\\d+\\.${format}$`).test(name));
    files.sort((a, b) => pageNumber(a) - pageNumber(b));
    if (files.length === 1) {
      return {
        data: await readFile(path.join(dir, files[0])),
        filename: files[0],
        contentType: format === "png" ? "image/png" : "image/svg+xml",
      };
    }
    const entries = {};
    for (const file of files) entries[file] = new Uint8Array(await readFile(path.join(dir, file)));
    return {
      data: Buffer.from(zipSync(entries)),
      filename: `document-${format}.zip`,
      contentType: "application/zip",
    };
  });
}

let versionPromise;
export function typstVersion() {
  versionPromise ??= run(["--version"], process.cwd(), 5000).then((result) => {
    const match = /typst (\S+)/.exec(result.stdout);
    return match ? match[1] : "unknown";
  });
  return versionPromise;
}
