import { compileSvg, exportDocument, typstVersion } from "./compile.mjs";

const MAX_BODY = 4 * 1024 * 1024;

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
  const body = JSON.stringify(value);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

async function getSource(req) {
  const body = await readBody(req);
  const parsed = JSON.parse(body || "{}");
  if (typeof parsed.source !== "string") throw new Error("Expected a source string.");
  return parsed.source;
}

export async function handleApi(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  try {
    if (req.method === "GET" && url.pathname === "/api/info") {
      return sendJson(res, 200, { typstVersion: await typstVersion() });
    }
    if (req.method === "POST" && url.pathname === "/api/compile") {
      return sendJson(res, 200, await compileSvg(await getSource(req)));
    }
    if (req.method === "POST" && url.pathname === "/api/export") {
      const format = url.searchParams.get("format") || "pdf";
      const file = await exportDocument(await getSource(req), format);
      res.writeHead(200, {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "no-store",
      });
      return res.end(file.data);
    }
    sendJson(res, 404, { error: "Not found." });
  } catch (error) {
    sendJson(res, 400, { error: error.message, diagnostics: error.diagnostics || [] });
  }
}
