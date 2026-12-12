import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 4500 + Math.floor(Math.random() * 300);
let server;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  server = spawn(process.execPath, ["server/index.mjs"], {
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

after(() => {
  server?.kill("SIGKILL");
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
