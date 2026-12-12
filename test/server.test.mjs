import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { request as httpRequest } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 4500 + Math.floor(Math.random() * 300);
let server;
let dataRoot;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function openDiagnostics(pathname) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path: pathname, headers: { Accept: "text/event-stream" } },
      (res) => {
        let buffer = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          buffer += chunk;
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";
          for (const event of events) {
            const lines = event.split("\n");
            const name = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
            const data = lines
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim())
              .join("\n");
            if (name !== "diagnostics" || !data) continue;
            try {
              const payload = JSON.parse(data);
              if (payload.diagnostics?.length) {
                req.destroy();
                resolve(payload.diagnostics);
              }
            } catch {
              // Ignore a malformed event; the next one can still be read.
            }
          }
        });
        res.on("end", () => reject(new Error("diagnostics stream ended")));
      },
    );
    req.on("error", reject);
    req.end();
    setTimeout(() => {
      req.destroy();
      reject(new Error("diagnostics stream timed out"));
    }, 15000).unref?.();
  });
}

function request(pathname, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path: pathname, method, headers },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

before(async () => {
  dataRoot = await mkdtemp(path.join(tmpdir(), "typst-web-data-"));
  await mkdir(path.join(dataRoot, "sub"), { recursive: true });
  await mkdir(path.join(dataRoot, ".hidden"), { recursive: true });
  await writeFile(path.join(dataRoot, "main.typ"), "= Main\n");
  await writeFile(path.join(dataRoot, "notes.typ"), "= Notes file\n");
  await writeFile(path.join(dataRoot, "chapter.typ"), "#let greeting = [Hello from chapter]\n");
  await writeFile(
    path.join(dataRoot, "project-main.typ"),
    "#import \"chapter.typ\": greeting\n= Project\n#greeting\n",
  );
  await writeFile(path.join(dataRoot, "sub", "lib.typ"), "= Library\n");
  await writeFile(path.join(dataRoot, "skip.txt"), "not typst\n");
  await writeFile(path.join(dataRoot, ".hidden", "hidden.typ"), "hidden\n");

  server = spawn(process.execPath, ["server/index.mjs", "--data", dataRoot], {
    cwd: root,
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) },
    stdio: ["ignore", "ignore", "ignore"],
  });

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      await request("/");
      return;
    } catch {
      await sleep(50);
    }
  }
  throw new Error("server did not start");
});

after(async () => {
  if (!server || server.exitCode !== null) return;
  server.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    sleep(2000),
  ]);
  if (server.exitCode === null) server.kill("SIGKILL");
  if (dataRoot) await rm(dataRoot, { recursive: true, force: true });
});

test("malformed URL returns 400 and keeps the server alive", async () => {
  const bad = await request("/%");
  assert.equal(bad.status, 400);
  assert.equal(server.exitCode, null);
  const alive = await request("/");
  assert.ok(alive.status === 200 || alive.status === 404);
});

test("encoded path traversal cannot escape dist", async () => {
  const sibling = `dist-audit-${process.pid}`;
  const directory = path.join(root, sibling);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "secret.txt"), "TOP SECRET");
  try {
    const result = await request(`/%2e%2e%2f${sibling}%2fsecret.txt`);
    assert.equal(result.status, 403);
    assert.ok(!result.body.includes("TOP SECRET"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("API rejects non-JSON and foreign origins", async () => {
  const body = JSON.stringify({ source: "= Hello" });

  const plain = await request("/api/compile", {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body,
  });
  assert.equal(plain.status, 415);

  const foreign = await request("/api/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
    body,
  });
  assert.equal(foreign.status, 403);

  const sameOrigin = await request("/api/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: `http://127.0.0.1:${port}` },
    body,
  });
  assert.equal(sameOrigin.status, 200);
  assert.match(sameOrigin.body, /<svg/);
});

test("missing assets return 404 instead of the app HTML", async () => {
  const missing = await request("/assets/missing.js");
  assert.equal(missing.status, 404);
});

test("tinymist publishes live lint diagnostics over SSE", async (t) => {
  const info = JSON.parse((await request("/api/info")).body);
  if (!info.tinymist) {
    t.skip("tinymist is not installed");
    return;
  }

  const session = `test-${Date.now()}`;
  const source = "#let f() = if true {\n  set text(red)\n  return;\n} else {\n  return [];\n}\n";
  const diagnostics = openDiagnostics(`/api/lint/stream?session=${session}`);

  const post = await request("/api/lint", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: session, entry: "main.typ", files: { "main.typ": source }, version: 1 }),
  });
  assert.equal(post.status, 202);

  const lints = await diagnostics;
  assert.ok(lints.some((item) => /discarded/.test(item.message) && item.source === "tinymist"));
});

test("--data exposes only .typ files and reads them", async () => {
  const list = JSON.parse((await request("/api/files")).body);
  assert.equal(list.root, dataRoot);
  assert.deepEqual(list.files, ["chapter.typ", "main.typ", "notes.typ", "project-main.typ", "sub/lib.typ"]);

  const notes = JSON.parse((await request("/api/file?path=notes.typ")).body);
  assert.equal(notes.path, "notes.typ");
  assert.equal(notes.content, "= Notes file\n");

  const nested = JSON.parse((await request("/api/file?path=sub%2Flib.typ")).body);
  assert.equal(nested.content, "= Library\n");

  const outside = await request("/api/file?path=..%2Fsecret.typ");
  assert.equal(outside.status, 400);

  const text = await request("/api/file?path=skip.txt");
  assert.equal(text.status, 400);

  const missing = await request("/api/file?path=missing.typ");
  assert.equal(missing.status, 404);
});

test("PUT /api/file saves a file inside the data root", async () => {
  const saved = await request("/api/file?path=notes.typ", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "= Saved notes\n" }),
  });
  assert.equal(saved.status, 200);
  assert.equal(JSON.parse((await request("/api/file?path=notes.typ")).body).content, "= Saved notes\n");

  const nested = await request("/api/file?path=sub%2Fsaved.typ", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "= Nested\n" }),
  });
  assert.equal(nested.status, 200);
  assert.equal(JSON.parse((await request("/api/file?path=sub%2Fsaved.typ")).body).content, "= Nested\n");

  const outside = await request("/api/file?path=..%2Foutside.typ", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "nope" }),
  });
  assert.equal(outside.status, 400);

  const text = await request("/api/file?path=skip.txt", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "nope" }),
  });
  assert.equal(text.status, 400);
});

test("compile project resolves imports and uses open-file overrides", async () => {
  const body = {
    entry: "project-main.typ",
    files: {
      "project-main.typ": "#import \"chapter.typ\": greeting\n= Project\n#greeting\n",
    },
  };
  const ok = await request("/api/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(ok.status, 200);
  const okResult = JSON.parse(ok.body);
  assert.ok(okResult.pages.length >= 1);
  assert.equal(okResult.diagnostics.filter((item) => item.severity === "error").length, 0);

  const broken = await request("/api/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...body,
      files: { ...body.files, "chapter.typ": "#let greeting = missing_value\n" },
    }),
  });
  assert.equal(broken.status, 200);
  const brokenResult = JSON.parse(broken.body);
  assert.ok(
    brokenResult.diagnostics.some(
      (item) => item.severity === "error" && item.file === "chapter.typ" && /unknown variable/.test(item.message),
    ),
  );
});
