import { compileProject, compileSvg, exportDocument, exportProject, typstVersion } from "./compile.mjs";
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
  if (typeof parsed.entry !== "string" || !parsed.files || typeof parsed.files !== "object" || Array.isArray(parsed.files)) {
    throw new Error("Invalid lint project.");
  }
  const version = Number(parsed.version);
  if (!Number.isInteger(version) || version < 1) throw new Error("Invalid lint version.");
  return { sessionId: parsed.sessionId, entry: parsed.entry, files: parsed.files, version };
}

async function getBody(req) {
  assertAllowedPost(req);
  const body = await readBody(req);
  const parsed = JSON.parse(body || "{}");
  const known = Array.isArray(parsed.known)
    ? parsed.known.filter((value) => typeof value === "string").slice(0, 1000)
    : [];
  if (parsed.files && typeof parsed.files === "object" && !Array.isArray(parsed.files)) {
    if (typeof parsed.entry !== "string") throw new Error("Expected a project entry file.");
    return { entry: parsed.entry, files: parsed.files, known };
  }
  if (typeof parsed.source === "string") return { source: parsed.source, known };
  throw new Error("Expected a source or project files.");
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
        await lintService.update(lint.sessionId, lint.entry, lint.files, lint.version);
      } catch {
        throw requestError(503, "Tinymist linting is unavailable.");
      }
      return sendJson(res, 202, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/compile") {
      const body = await getBody(req);
      return sendJson(
        res,
        200,
        body.entry
          ? await compileProject(body.entry, body.files, request.signal, new Set(body.known))
          : await compileSvg(body.source, request.signal, new Set(body.known)),
      );
    }
    if (req.method === "POST" && url.pathname === "/api/export") {
      const format = url.searchParams.get("format") || "pdf";
      const body = await getBody(req);
      const file = body.entry
        ? await exportProject(body.entry, body.files, format, request.signal)
        : await exportDocument(body.source, format, request.signal);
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
