import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApi } from "./http.mjs";
import { configureDataRoot, getDataRoot } from "./files.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";

function dataArgument() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--data") {
      if (!args[i + 1]) {
        console.error("--data requires a folder path.");
        process.exit(2);
      }
      return args[i + 1];
    }
    if (args[i].startsWith("--data=")) return args[i].slice("--data=".length);
  }
  return undefined;
}

const dataDir = dataArgument();
if (dataDir) configureDataRoot(dataDir);

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json",
};

createServer(async (req, res) => {
  try {
    if (req.url?.startsWith("/api/")) return await handleApi(req, res);

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad request");
      return;
    }

    let file = path.resolve(dist, `.${pathname}`);
    const relative = path.relative(dist, file);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      res.writeHead(403).end("Forbidden");
      return;
    }

    try {
      if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    } catch {
      if (path.extname(pathname) || pathname.startsWith("/assets/")) {
        res.writeHead(404).end("Not found");
        return;
      }
      file = path.join(dist, "index.html");
    }
    try {
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch {
      res.writeHead(404).end("Not found");
    }
  } catch {
    if (!res.headersSent) res.writeHead(500).end("Internal server error");
    else res.destroy();
  }
}).listen(port, host, () => {
  console.log(`typst-web running at http://${host}:${port}`);
  console.log(`data folder: ${getDataRoot()}`);
});
