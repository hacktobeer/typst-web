import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
const SKIP = new Set([".git", "node_modules", ".DS_Store"]);
let dataRoot = path.resolve(process.env.TYPST_WEB_DATA || path.join(projectRoot, "data"));

export function configureDataRoot(dir) {
  dataRoot = path.resolve(dir);
}

export function getDataRoot() {
  return dataRoot;
}

function fileError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function safeInside(root, relative) {
  if (typeof relative !== "string" || relative.trim() === "") {
    throw fileError(400, "Invalid file path.");
  }
  const normalized = relative.replace(/\\/g, "/");
  const parts = normalized.split("/");
  if (path.isAbsolute(normalized) || parts.some((part) => part === "" || part === "." || part === "..")) {
    throw fileError(400, "Invalid file path.");
  }
  const absolute = path.resolve(root, normalized);
  const inside = path.relative(root, absolute);
  if (!inside || inside === ".." || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
    throw fileError(400, "Invalid file path.");
  }
  return { absolute, relative: inside.split(path.sep).join("/") };
}

function safePath(relative) {
  return safeInside(dataRoot, relative);
}

export async function listTypFiles() {
  const found = [];

  async function walk(directory, prefix) {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (found.length >= 1000) return;
      if (entry.name.startsWith(".") || SKIP.has(entry.name)) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(path.join(directory, entry.name), relative);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".typ")) {
        found.push(relative);
      }
    }
  }

  await walk(dataRoot, "");
  found.sort();
  return { root: dataRoot, files: found };
}

export async function readTypFile(relative) {
  const { absolute, relative: clean } = safePath(relative);
  if (!clean.toLowerCase().endsWith(".typ")) throw fileError(400, "Only .typ files can be opened.");
  let info;
  try {
    info = await stat(absolute);
  } catch {
    throw fileError(404, "File not found.");
  }
  if (!info.isFile()) throw fileError(400, "Not a file.");
  if (info.size > MAX_FILE_BYTES) throw fileError(413, "File is larger than 2 MB.");
  return { path: clean, content: await readFile(absolute, "utf8") };
}

export async function writeTypFile(relative, content) {
  const { absolute, relative: clean } = safePath(relative);
  if (!clean.toLowerCase().endsWith(".typ")) throw fileError(400, "Only .typ files can be saved.");
  if (typeof content !== "string") throw fileError(400, "Expected file content.");
  if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) throw fileError(413, "File is larger than 2 MB.");

  await mkdir(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(temporary, content, "utf8");
    await rename(temporary, absolute);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return { path: clean };
}

function validateTyp(relative) {
  if (typeof relative !== "string" || !relative.toLowerCase().endsWith(".typ")) {
    throw fileError(400, "Only .typ files are supported.");
  }
}

export function validateProjectFiles(files) {
  if (!files || typeof files !== "object" || Array.isArray(files)) {
    throw fileError(400, "Expected a files object.");
  }
  const entries = Object.entries(files);
  if (entries.length > 100) throw fileError(413, "Too many open files.");
  let total = 0;
  for (const [relative, content] of entries) {
    validateTyp(relative);
    if (typeof content !== "string") throw fileError(400, `Invalid content for ${relative}.`);
    const bytes = Buffer.byteLength(content, "utf8");
    if (bytes > MAX_FILE_BYTES) throw fileError(413, `File is larger than 2 MB: ${relative}.`);
    total += bytes;
  }
  if (total > 8 * 1024 * 1024) throw fileError(413, "Open files are larger than 8 MB.");
  return files;
}

export function validateEntry(relative) {
  validateTyp(relative);
  const { relative: clean } = safeInside(dataRoot, relative);
  return clean;
}

export async function copyProjectTo(target) {
  try {
    await cp(dataRoot, target, {
      recursive: true,
      force: true,
      filter: (source) => {
        if (source === dataRoot) return true;
        const base = path.basename(source);
        return !base.startsWith(".") && !SKIP.has(base);
      },
    });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export async function writeProjectFile(root, relative, content) {
  validateTyp(relative);
  if (typeof content !== "string") throw fileError(400, "Expected file content.");
  if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) throw fileError(413, "File is larger than 2 MB.");
  const { absolute, relative: clean } = safeInside(root, relative);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, content, "utf8");
  return clean;
}
