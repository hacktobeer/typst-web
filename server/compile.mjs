import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync } from "fflate";

const TYPST = process.env.TYPST || "typst";
const MAX_SOURCE = 2 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

const ANSI = /\x1b\[[0-9;]*m/g;

function failureMessage(stderr) {
  const text = stderr.replace(ANSI, "").trim();
  return text.split("\n").slice(-4).join(" ").slice(0, 2000) || "Compilation failed.";
}

function run(args, cwd, timeout = TIMEOUT_MS, signal) {
  return new Promise((resolve) => {
    const child = spawn(TYPST, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let aborted = false;
    let settled = false;
    let timer;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = () => {
      aborted = true;
      child.kill("SIGKILL");
    };

    timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeout);

    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }

    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => {
      finish({ code: -1, stdout, stderr: stderr + String(error), timedOut, aborted });
    });
    child.on("close", (code) => {
      finish({ code, stdout, stderr, timedOut, aborted });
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

export async function compileSvg(source, signal, known = new Set()) {
  const started = performance.now();
  return withWorkspace(source, async (dir) => {
    const result = await run(
      ["compile", "--diagnostic-format", "short", "--root", dir, "main.typ", "page-{0p}.svg"],
      dir,
      TIMEOUT_MS,
      signal,
    );

    if (result.aborted) {
      return { pages: [], diagnostics: [], elapsedMs: Math.round(performance.now() - started) };
    }

    const diagnostics = parseDiagnostics(result.stderr);
    if (result.timedOut) {
      diagnostics.push({ file: "main.typ", line: 1, column: 1, severity: "error", message: "Compilation timed out." });
    }
    if (result.code !== 0 && !diagnostics.some((item) => item.severity === "error")) {
      diagnostics.push({ file: "main.typ", line: 1, column: 1, severity: "error", message: failureMessage(result.stderr) });
    }

    const files = (await readdir(dir)).filter((name) => /^page-\d+\.svg$/.test(name));
    files.sort((a, b) => pageNumber(a) - pageNumber(b));
    const pages = [];
    for (const file of files) {
      const svg = await readFile(path.join(dir, file), "utf8");
      const hash = createHash("sha1").update(svg).digest("hex");
      const page = { hash, ...parseSize(svg) };
      if (!known.has(hash)) page.svg = svg;
      pages.push(page);
    }
    return { pages, diagnostics, elapsedMs: Math.round(performance.now() - started) };
  });
}

export async function exportDocument(source, format, signal) {
  if (!["pdf", "png", "svg"].includes(format)) throw new Error("Unsupported export format.");
  return withWorkspace(source, async (dir) => {
    const pattern = format === "pdf" ? "document.pdf" : `page-{0p}.${format}`;
    const args = ["compile", "--diagnostic-format", "short", "--root", dir];
    if (format === "png") args.push("--ppi", "144");
    args.push("main.typ", pattern);

    const result = await run(args, dir, TIMEOUT_MS, signal);
    if (result.aborted) {
      const error = new Error("Compilation aborted.");
      error.diagnostics = [];
      throw error;
    }

    const diagnostics = parseDiagnostics(result.stderr);
    if (result.code !== 0 || result.timedOut) {
      const message = diagnostics.find((item) => item.severity === "error")?.message || failureMessage(result.stderr);
      const error = new Error(message);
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
