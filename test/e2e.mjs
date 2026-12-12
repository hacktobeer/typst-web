import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 4300 + Math.floor(Math.random() * 200);
const base = `http://127.0.0.1:${port}`;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = path.join(homedir(), ".cache", "ms-playwright");
  try {
    for (const dir of readdirSync(cache).filter((name) => name.startsWith("chromium-")).sort().reverse()) {
      const candidate = path.join(cache, dir, "chrome-linux64", "chrome");
      if (existsSync(candidate)) return candidate;
    }
  } catch {
    // Fall back to Playwright's installed browser.
  }
  return undefined;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/info`);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Server did not start");
}

async function waitReady(page) {
  await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
}

async function run() {
  if (!existsSync(path.join(root, "dist", "index.html"))) {
    throw new Error("dist is missing; run npm run build first");
  }

  const dataRoot = await mkdtemp(path.join(tmpdir(), "typst-web-e2e-data-"));
  await writeFile(path.join(dataRoot, "main.typ"), "= Main file\n\nMain content.\n");
  await writeFile(path.join(dataRoot, "notes.typ"), "= Notes file\n\nOpened from the data folder.\n");
  await writeFile(path.join(dataRoot, "chapter.typ"), "#let greeting = [Hello from chapter]\n");
  await writeFile(
    path.join(dataRoot, "project-main.typ"),
    "#import \"chapter.typ\": greeting\n= Project\n#greeting\n",
  );

  const server = spawn(process.execPath, ["server/index.mjs", "--data", dataRoot], {
    cwd: root,
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (chunk) => process.stderr.write(chunk));

  const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  const page = await context.newPage();
  const errors = [];
  let dialogs = 0;
  page.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.accept();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  try {
    await waitForServer();
    const serverInfo = await (await fetch(`${base}/api/info`)).json();
    await page.goto(base);
    await page.waitForSelector(".paper img", { timeout: 15000 });
    assert.equal(await page.locator(".title-button").innerText(), "Typst Playground");
    console.log("ok 1/9 initial preview");

    await page.locator('.rail:not(.rail-mobile) [aria-label="Explore files"]').click();
    await page.waitForSelector(".file-row");
    await page.locator(".file-row", { hasText: "notes.typ" }).click();
    await page.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("Opened from the data folder"));
    assert.match(await page.locator(".title-button").innerText(), /notes\.typ/);
    await page.locator(".panel-close").click();
    console.log("ok file opener");

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("= Notes file\n\nSaved from the browser.\n");
    await page.keyboard.press("Control+S");
    await page.waitForSelector(".toast");
    assert.match(await page.locator(".toast").innerText(), /saved/i);
    await page.waitForTimeout(500);
    assert.match(readFileSync(path.join(dataRoot, "notes.typ"), "utf8"), /Saved from the browser/);
    console.log("ok file save");

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("#undefined_fn()");
    await page.waitForSelector(".compile-status.error", { timeout: 15000 });
    assert.equal(await page.locator(".rail:not(.rail-mobile) .rail-badge").innerText(), "1");
    assert.ok((await page.locator(".paper img").count()) >= 1, "last good preview must stay");
    assert.ok((await page.locator(".cm-editor").innerText()).includes("undefined_fn"));
    console.log("ok 2/9 compiler errors and last good preview");

    await page.locator('.rail:not(.rail-mobile) [aria-label="See issues and suggestions"]').click();
    await page.waitForSelector(".issue-row");
    assert.ok((await page.locator(".issue-row").innerText()).includes("unknown variable"));
    await page.locator(".panel-close").click();
    console.log("ok 3/9 issues panel");

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("= Heading\nplain");
    await page.keyboard.press("Control+A");
    await page.locator('[aria-label="Change heading levels"]').click();
    const mixed = await page.locator(".cm-content").innerText();
    assert.match(mixed, /= Heading/);
    assert.match(mixed, /= plain/);
    assert.ok(!mixed.includes("= ="));
    console.log("ok mixed formatting");

    await page.getByRole("button", { name: "File", exact: true }).click();
    await page.locator(".menu-item", { hasText: "New file" }).click();
    await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
    assert.ok((await page.locator(".paper img").count()) >= 1);
    assert.ok(dialogs >= 1, "new file should confirm replacing the document");
    console.log("ok 4/9 new file");

    await page.getByRole("button", { name: "View", exact: true }).click();
    await page.locator(".menu-item", { hasText: "Theme" }).hover();
    await page.locator(".menu-item").filter({ hasText: /^Dark$/ }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    await page.reload();
    await page.waitForSelector(".paper img", { timeout: 15000 });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    console.log("ok 5/9 theme persistence");

    await page.getByRole("button", { name: "View", exact: true }).click();
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role")), "menuitem");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".side-panel");
    assert.match(await page.locator(".side-panel-header").innerText(), /Search/);
    await page.locator(".panel-close").click();
    console.log("ok keyboard menu");

    await page.locator('.rail:not(.rail-mobile) [aria-label="Open settings"]').click();
    const fontSize = page.locator(".setting-input.number");
    await fontSize.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("15", { delay: 50 });
    await fontSize.press("Enter");
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector(".app")).getPropertyValue("--editor-font-size").trim() === "15px",
    );
    await page.locator(".panel-close").click();
    console.log("ok 6/9 settings apply");

    const downloadPromise = page.waitForEvent("download", { timeout: 15000 });
    await page.locator('[aria-label="Quick export (PDF)"]').click();
    const download = await downloadPromise;
    const file = await download.path();
    const bytes = readFileSync(file);
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
    console.log("ok 7/9 PDF export");

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("= Share test\n\nHello from E2E.");
    await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
    await page.locator(".share-button").click();
    const shareUrl = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(shareUrl, /#s=/);

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("= Local draft");
    await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
    await page.waitForTimeout(700);

    const shared = await context.newPage();
    await shared.goto(shareUrl);
    await shared.waitForSelector(".paper img", { timeout: 15000 });
    assert.match(await shared.locator(".cm-content").innerText(), /Share test/);
    assert.equal(await shared.locator(".title-button").innerText(), "Shared document");
    await shared.waitForTimeout(700);
    const saved = await shared.evaluate(() => localStorage.getItem("typst-web-state"));
    assert.match(saved || "", /Local draft/);
    await shared.close();
    console.log("ok 8/9 share link round-trip");

    await page.setInputFiles('input[type="file"]', {
      name: "uploaded.typ",
      mimeType: "text/plain",
      buffer: Buffer.from("= Uploaded\n\nHello."),
    });
    await page.waitForFunction(() => document.querySelector(".title-button")?.textContent?.trim() === "uploaded");
    await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
    assert.match(await page.locator(".cm-content").innerText(), /Uploaded/);
    assert.ok(dialogs >= 2, "upload should confirm replacing the document");
    console.log("ok 9/9 upload file");

    await page.setInputFiles('input[type="file"]', {
      name: "big.typ",
      mimeType: "text/plain",
      buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 97),
    });
    await page.waitForSelector(".toast");
    assert.match(await page.locator(".toast").innerText(), /2 MB/);
    assert.match(await page.locator(".cm-content").innerText(), /Uploaded/);
    console.log("ok upload size limit");

    const errorsBeforeFailure = errors.length;
    await page.route("**/api/compile", (route) => route.abort());
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("= failed");
    await page.waitForSelector(".compile-status.error", { timeout: 10000 });
    assert.ok(!(await page.locator(".compile-status").getAttribute("title") || "").startsWith("Ready"));
    await page.unroute("**/api/compile");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("= recovered");
    await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
    errors.splice(errorsBeforeFailure);
    console.log("ok failed compile status");

    if (serverInfo.tinymist) {
      await page.locator(".cm-content").click();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("#let f() = if true {\n  set text(red)\n  return;\n} else {\n  return [];\n}\n");
      await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
      await page.locator('.rail:not(.rail-mobile) [aria-label="See issues and suggestions"]').click();
      await page.waitForFunction(
        () => [...document.querySelectorAll(".issue-row")].some((row) => row.textContent?.includes("implicitly discarded")),
        null,
        { timeout: 15000 },
      );
      const lintRow = page.locator(".issue-row").filter({ hasText: "implicitly discarded" });
      assert.match(await lintRow.innerText(), /tinymist/i);
      await page.locator(".panel-close").click();
      console.log("ok tinymist lint");
    }

    await page.locator('.rail:not(.rail-mobile) [aria-label="Explore files"]').click();
    await page.waitForSelector(".file-row");
    await page.locator(".file-row", { hasText: "project-main.typ" }).click();
    await page.waitForSelector(".file-tab");
    await page.waitForSelector(".compile-status.ready", { timeout: 15000 });
    await page.locator(".file-row", { hasText: "chapter.typ" }).click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".file-tab-name")].some((tab) => tab.textContent?.includes("chapter.typ")),
    );
    await page.waitForSelector(".compile-status.ready", { timeout: 15000 });

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("#let greeting = missing_value\n");
    await page.locator(".file-tab-name", { hasText: "project-main.typ" }).click();
    await page.waitForSelector(".compile-status.error", { timeout: 15000 });
    await page.locator('.rail:not(.rail-mobile) [aria-label="See issues and suggestions"]').click();
    await page.waitForFunction(
      () => [...document.querySelectorAll(".issue-row")].some((row) => row.textContent?.includes("chapter.typ")),
      null,
      { timeout: 15000 },
    );
    await page.locator(".issue-row").filter({ hasText: "chapter.typ" }).first().click();
    await page.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("missing_value"));
    assert.ok(
      await page
        .locator(".file-tab-name", { hasText: "chapter.typ" })
        .evaluate((tab) => tab.closest(".file-tab")?.classList.contains("active")),
    );
    await page.locator(".panel-close").click();
    console.log("ok multi-file editing");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    assert.ok(await page.locator(".rail-mobile").isVisible());
    assert.ok(await page.locator(".mobile-tabs").isVisible());
    await page.locator(".mobile-tab", { hasText: "Preview" }).click();
    await page.waitForTimeout(300);
    assert.ok(await page.locator(".preview-pane").isVisible());
    assert.ok(!(await page.locator(".editor-pane").isVisible()));
    await page.locator(".mobile-tab", { hasText: "Code" }).click();
    assert.ok(await page.locator(".editor-pane").isVisible());
    console.log("ok mobile editor/preview tabs");

    assert.deepEqual(errors, [], `browser errors: ${errors.join("; ")}`);
    console.log("\nE2E passed");
  } finally {
    await browser.close();
    if (dataRoot) await rm(dataRoot, { recursive: true, force: true }).catch(() => {});
    if (server.exitCode === null) {
      server.kill("SIGTERM");
      await Promise.race([
        new Promise((resolve) => server.once("exit", resolve)),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
      if (server.exitCode === null) server.kill("SIGKILL");
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
