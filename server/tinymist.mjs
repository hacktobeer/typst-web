import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { copyProjectTo, writeProjectFile } from "./files.mjs";

const BIN = process.env.TINYMIST || "tinymist";
const DISABLED = process.env.TINYMIST_DISABLE === "1";
const SESSION_ID = /^[A-Za-z0-9-]{1,64}$/;
const LINT_CONFIG = { tinymist: { lint: { enabled: true, when: "onSave" } } };
const TIMEOUT_MS = 10_000;
const IDLE_CLOSE_MS = 5_000;

let versionPromise;

export function tinymistVersion() {
  if (DISABLED) return Promise.resolve(null);
  versionPromise ??= new Promise((resolve) => {
    const child = spawn(BIN, ["--version"], { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill("SIGKILL");
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 5000);
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", () => finish(null));
    child.on("close", () => {
      const version = /tinymist\s+v?([^\s]+)/i.exec(output)?.[1];
      const typstVersion = /Typst Version:\s*([^\s]+)/i.exec(output)?.[1] ?? null;
      finish(version ? { version, typstVersion } : null);
    });
  });
  return versionPromise;
}

function configFor(section) {
  if (!section) return LINT_CONFIG;
  let value = LINT_CONFIG;
  for (const part of section.split(".")) value = value?.[part];
  return value ?? null;
}

function writeEvent(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

class TinymistSession {
  constructor(id, onClose) {
    this.id = id;
    this.onClose = onClose;
    this.child = null;
    this.ready = null;
    this.workspace = null;
    this.uri = null;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.opened = false;
    this.version = 0;
    this.entry = null;
    this.files = {};
    this.lints = [];
    this.clients = new Set();
    this.closeTimer = null;
    this.shuttingDown = false;
    this.queue = Promise.resolve();
  }

  async ensure(entry, files) {
    if (this.shuttingDown) throw new Error("Tinymist session is closed.");
    if (this.child) return;
    if (!this.ready) {
      this.ready = this.start(entry, files).finally(() => {
        this.ready = null;
      });
    }
    await this.ready;
  }

  async start(entry, files) {
    this.workspace = await mkdtemp(path.join(tmpdir(), "typst-web-lsp-"));
    await copyProjectTo(this.workspace);
    for (const [relative, content] of Object.entries(files)) {
      await writeProjectFile(this.workspace, relative, content);
    }
    this.entry = entry;
    this.files = files;
    this.uri = pathToFileURL(path.join(this.workspace, entry)).href;

    const child = spawn(BIN, ["lsp"], {
      cwd: this.workspace,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, TINYMIST_LOG: "error" },
    });
    this.child = child;
    this.buffer = Buffer.alloc(0);
    child.stdout.on("data", (chunk) => this.onData(chunk));
    child.stderr.on("data", () => {
      // Tinymist logs to stderr. Diagnostics arrive over LSP.
    });
    child.on("error", () => this.onExit());
    child.on("exit", () => this.onExit());

    const rootUri = pathToFileURL(this.workspace).href;
    await this.request("initialize", {
      processId: process.pid,
      rootUri,
      capabilities: {
        workspace: { configuration: true, workspaceFolders: true },
        textDocument: {
          publishDiagnostics: { relatedInformation: true },
          synchronization: { didSave: true },
        },
      },
      workspaceFolders: [{ uri: rootUri, name: "typst-web" }],
      initializationOptions: LINT_CONFIG,
    });
    this.notify("initialized", {});
    this.notify("workspace/didChangeConfiguration", { settings: LINT_CONFIG });
  }

  onExit() {
    if (!this.child) return;
    this.child = null;
    this.ready = null;
    this.opened = false;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("Tinymist exited."));
    }
    this.pending.clear();
  }

  send(message) {
    if (!this.child?.stdin.writable) throw new Error("Tinymist is not running.");
    const json = JSON.stringify(message);
    this.child.stdin.write(`Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`);
  }

  request(method, params) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Tinymist request timed out: ${method}`));
      }, TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.send({ jsonrpc: "2.0", id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  notify(method, params) {
    this.send({ jsonrpc: "2.0", method, params });
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (true) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const header = this.buffer.subarray(0, headerEnd).toString("utf8");
      const match = /Content-Length: (\d+)/i.exec(header);
      if (!match) {
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) return;
      const body = this.buffer.subarray(start, start + length).toString("utf8");
      this.buffer = this.buffer.subarray(start + length);
      try {
        this.onMessage(JSON.parse(body));
      } catch {
        // Ignore malformed messages; the next message can still be read.
      }
    }
  }

  onMessage(message) {
    if (message.id !== undefined && message.method) {
      this.onServerRequest(message);
      return;
    }
    if (message.id !== undefined) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message || "Tinymist request failed."));
      else pending.resolve(message.result);
      return;
    }
    if (message.method === "textDocument/publishDiagnostics") {
      this.onDiagnostics(message.params);
    }
  }

  onServerRequest(message) {
    let result = null;
    if (message.method === "workspace/configuration") {
      const items = message.params?.items ?? [];
      result = items.map((item) => configFor(item.section));
    } else if (message.method === "workspace/workspaceFolders") {
      result = [{ uri: pathToFileURL(this.workspace).href, name: "typst-web" }];
    }
    try {
      this.send({ jsonrpc: "2.0", id: message.id, result });
    } catch {
      // The process is gone.
    }
  }

  onDiagnostics(params) {
    if (params.uri !== this.uri) return;
    const lints = (params.diagnostics ?? [])
      .filter((diagnostic) => diagnostic.source !== "typst")
      .map((diagnostic) => ({
        file: this.entry ?? "main.typ",
        line: (diagnostic.range?.start?.line ?? 0) + 1,
        column: (diagnostic.range?.start?.character ?? 0) + 1,
        severity:
          diagnostic.severity === 1
            ? "error"
            : diagnostic.severity === 2
              ? "warning"
              : diagnostic.severity === 3
                ? "info"
                : "hint",
        message: diagnostic.message || "Lint issue",
        source: "tinymist",
      }));

    if (lints.length === 0) return;
    this.lints = lints;
    for (const client of [...this.clients]) {
      try {
        writeEvent(client, "diagnostics", { version: this.version, diagnostics: lints });
      } catch {
        this.clients.delete(client);
      }
    }
  }

  cancelClose() {
    if (!this.closeTimer) return;
    clearTimeout(this.closeTimer);
    this.closeTimer = null;
  }

  scheduleClose() {
    this.cancelClose();
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      if (this.clients.size > 0) return;
      this.close();
    }, IDLE_CLOSE_MS);
    this.closeTimer.unref?.();
  }

  update(entry, files, version) {
    this.cancelClose();
    this.queue = this.queue.catch(() => {}).then(() => this.applyUpdate(entry, files, version));
    return this.queue;
  }

  async applyUpdate(entry, files, version) {
    await this.ensure(entry, files);
    if (this.opened && entry === this.entry && version <= this.version) return;

    this.lints = [];
    for (const [relative, content] of Object.entries(files)) {
      await writeProjectFile(this.workspace, relative, content);
    }

    if (this.opened && entry !== this.entry && this.uri) {
      try {
        this.notify("textDocument/didClose", { textDocument: { uri: this.uri } });
      } catch {
        // The process is gone.
      }
      this.opened = false;
    }

    this.entry = entry;
    this.files = files;
    this.uri = pathToFileURL(path.join(this.workspace, entry)).href;
    const text = files[entry] ?? "";

    if (!this.opened) {
      this.notify("textDocument/didOpen", {
        textDocument: { uri: this.uri, languageId: "typst", version, text },
      });
      this.opened = true;
    } else {
      this.notify("textDocument/didChange", {
        textDocument: { uri: this.uri, version },
        contentChanges: [{ text }],
      });
    }

    this.notify("textDocument/didSave", {
      textDocument: { uri: this.uri },
      text,
    });

    this.version = version;
  }

  subscribe(req, res) {
    this.cancelClose();
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(": connected\n\n");
    if (this.lints.length > 0) {
      writeEvent(res, "diagnostics", { version: this.version, diagnostics: this.lints });
    }
    this.clients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        cleanup();
      }
    }, 15_000);
    heartbeat.unref?.();
    const cleanup = () => {
      clearInterval(heartbeat);
      if (!this.clients.delete(res)) return;
      if (this.clients.size === 0) this.scheduleClose();
    };
    req.on("close", cleanup);
    res.on("close", cleanup);
  }

  close() {
    this.shuttingDown = true;
    this.cancelClose();
    if (this.child) {
      try {
        this.child.stdin.end();
      } catch {
        // The pipe is already closed.
      }
      this.child.kill("SIGKILL");
      this.child = null;
    }
    this.ready = null;
    for (const client of this.clients) {
      try {
        client.end();
      } catch {
        // The client is gone.
      }
    }
    this.clients.clear();
    if (this.workspace) {
      try {
        rmSync(this.workspace, { recursive: true, force: true });
      } catch {
        // Best effort.
      }
      this.workspace = null;
    }
    this.onClose();
  }
}

class LintService {
  constructor() {
    this.sessions = new Map();
    this.shuttingDown = false;
  }

  getSession(sessionId) {
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = new TinymistSession(sessionId, () => this.sessions.delete(sessionId));
      this.sessions.set(sessionId, session);
    }
    return session;
  }

  update(sessionId, entry, files, version) {
    if (DISABLED) throw new Error("Tinymist is disabled.");
    if (!SESSION_ID.test(sessionId)) throw new Error("Invalid lint session.");
    return this.getSession(sessionId).update(entry, files, version);
  }

  subscribe(sessionId, req, res) {
    if (!SESSION_ID.test(sessionId)) {
      res.writeHead(400).end("Invalid session");
      return;
    }
    this.getSession(sessionId).subscribe(req, res);
  }

  shutdown() {
    this.shuttingDown = true;
    for (const session of this.sessions.values()) session.close();
    this.sessions.clear();
  }
}

export const lintService = new LintService();

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    lintService.shutdown();
    process.exit(0);
  });
}
process.once("exit", () => lintService.shutdown());
