import { compileSvg, exportDocument, typstVersion } from "./compile.mjs";
import { lintService, tinymistVersion } from "./tinymist.mjs";
import { listTypFiles, readTypFile, writeTypFile } from "./files.mjs";

const MAX_BODY = 4 * 1024 * 1024;
const JSON_TYPE = /^application\/json\b/i;

function requestError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res, status, value) {
  if (res.writableEnded || res.destroyed || res.headersSent) return;
  const body = JSON.stringify(value);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

function assertAllowedPost(req) {
  const origin = req.headers.origin;
  if (origin) {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).host.toLowerCase() === String(req.headers.host || "").toLowerCase();
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) throw requestError(403, "Cross-origin requests are not allowed.");
  }

  if (!JSON_TYPE.test(req.headers["content-type"] || "")) {
    throw requestError(415, "Expected Content-Type: application/json.");
  }
}

async function getLintRequest(req) {
  assertAllowedPost(req);
  const body = await readBody(req);
  const parsed = JSON.parse(body || "{}");
  if (typeof parsed.sessionId !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(parsed.sessionId)) {
    throw new Error("Invalid lint session.");
  }
  if (typeof parsed.source !== "string" || parsed.source.length > 2 * 1024 * 1024) {
    throw new Error("Invalid lint source.");
  }
  const version = Number(parsed.version);
  if (!Number.isInteger(version) || version < 1) throw new Error("Invalid lint version.");
  return { sessionId: parsed.sessionId, source: parsed.source, version };
}

async function getBody(req) {
  assertAllowedPost(req);
  const body = await readBody(req);
  const parsed = JSON.parse(body || "{}");
  if (typeof parsed.source !== "string") throw new Error("Expected a source string.");
  const known = Array.isArray(parsed.known)
    ? parsed.known.filter((value) => typeof value === "string").slice(0, 1000)
    : [];
  return { source: parsed.source, known };
}

function abortFor(req, res) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on("aborted", abort);
  res.on("close", onClose);
  return {
    signal: controller.signal,
    dispose: () => {
      req.off("aborted", abort);
      res.off("close", onClose);
    },
  };
}

export async function handleApi(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  const request = abortFor(req, res);
  try {
    if (req.method === "GET" && url.pathname === "/api/info") {
      return sendJson(res, 200, { typstVersion: await typstVersion(), tinymist: await tinymistVersion() });
    }
    if (req.method === "GET" && url.pathname === "/api/files") {
      return sendJson(res, 200, await listTypFiles());
    }
    if (req.method === "GET" && url.pathname === "/api/file") {
      const filePath = url.searchParams.get("path") || "";
      return sendJson(res, 200, await readTypFile(filePath));
    }
    if (req.method === "PUT" && url.pathname === "/api/file") {
      assertAllowedPost(req);
      const filePath = url.searchParams.get("path") || "";
      const parsed = JSON.parse((await readBody(req)) || "{}");
      if (typeof parsed.content !== "string") throw new Error("Expected file content.");
      return sendJson(res, 200, await writeTypFile(filePath, parsed.content));
    }
    if (req.method === "GET" && url.pathname === "/api/lint/stream") {
      const sessionId = url.searchParams.get("session") || "";
      return lintService.subscribe(sessionId, req, res);
    }
    if (req.method === "POST" && url.pathname === "/api/lint") {
      const lint = await getLintRequest(req);
      try {
        await lintService.update(lint.sessionId, lint.source, lint.version);
      } catch {
        throw requestError(503, "Tinymist linting is unavailable.");
      }
      return sendJson(res, 202, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/compile") {
      const { source, known } = await getBody(req);
      return sendJson(res, 200, await compileSvg(source, request.signal, new Set(known)));
    }
    if (req.method === "POST" && url.pathname === "/api/export") {
      const format = url.searchParams.get("format") || "pdf";
      const { source } = await getBody(req);
      const file = await exportDocument(source, format, request.signal);
      if (res.writableEnded || res.destroyed) return;
      res.writeHead(200, {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "no-store",
      });
      return res.end(file.data);
    }
    sendJson(res, 404, { error: "Not found." });
  } catch (error) {
    sendJson(res, error.status || 400, { error: error.message, diagnostics: error.diagnostics || [] });
  } finally {
    request.dispose();
  }
}
