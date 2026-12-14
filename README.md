# typst-web

A local web interface for typst.
It wraps the installed `typst` compiler in a small Node server and renders the
compiled pages in a React + CodeMirror 6 editor.

<img width="434" height="232" alt="typst-web-screenshot" src="https://github.com/user-attachments/assets/69afcfba-aa49-4c12-a48d-5c1934ed3a01" />

Note: In case you prefer a client only Typst web interface based on a WebAssembly runtime, look at https://github.com/ost-fh/typst-web

## Requirements

- Node.js 20.19+ or 22.12+ (tested on Node 26)
- `typst` 0.15.x on `PATH`
- Optional: `tinymist` 0.15.x (Typst 0.15.1) on `PATH` for live linting

```sh
typst --version
node --version
```

## Run

```sh
npm install
npm run dev
```

Open <http://127.0.0.1:5173>.

For a production build:

```sh
npm run build
npm start
```

Open <http://127.0.0.1:3000>. The server binds to localhost by default.
Override with `HOST` and `PORT`, and the compiler executable with `TYPST`.

### Ports

The frontend and API share one port.

Dev server:

```sh
npm run dev -- --port 4000
```

Add `--strictPort` to fail instead of choosing the next free port, or set an
explicit host:

```sh
npm run dev -- --host 127.0.0.1 --port 4000 --strictPort
```

Production:

```sh
npm run build
PORT=8080 npm start
```

With a custom host:

```sh
HOST=0.0.0.0 PORT=8080 npm start
```

Defaults are `127.0.0.1:5173` for `npm run dev` and `127.0.0.1:3000` for
`npm start`. Keep the host on localhost unless the compiler server is isolated.

## Docker

```sh
docker build -t typst-web .
docker run --rm -p 3000:3000 -v "$PWD/data:/data" typst-web
```

Open <http://127.0.0.1:3000>. The image bundles Typst 0.15.1 and Tinymist
0.15.14, binds to `0.0.0.0:3000`, runs as the unprivileged `node` user and
uses `/data` as its data folder. Mount a host folder there to keep documents,
or set `TYPST_WEB_DATA` to another path.

Every push to `main` builds the image in
`.github/workflows/docker.yml` and pushes it to
`ghcr.io/hacktobeer/typst-web` tagged `latest` and `sha-<commit>`.

## Project files

The server can expose a folder of `.typ` files. Start the production server with
`--data`:

```sh
npm start -- --data /path/to/project
```

For the dev server, use the `TYPST_WEB_DATA` environment variable:

```sh
TYPST_WEB_DATA=/path/to/project npm run dev
```

If neither is set, the server uses `./data`, which is ignored by git. The
**Files** panel lists `.typ` files under that folder; click one to open it.
Open files appear as tabs above the editor. The active tab is the compile entry,
and **Save** or <kbd>Ctrl-S</kbd> writes that file back. Imports work across
open files and the rest of the data folder; unsaved open files override their
on-disk versions for preview and linting.
Only the configured folder is listed, and only `.typ` files are exposed.

## Live linting (optional)

Tinymist runs as a language server next to the app. It adds static lint
warnings and errors to the editor and the Issues panel. The normal compiler
diagnostics still come from `typst`.

Install a release that matches Typst 0.15.1. The v0.15.14 release is tested:

<https://github.com/Myriad-Dreamin/tinymist/releases>

Put the binary on `PATH` or point `TINYMIST` at it:

```sh
tinymist --version          # should report Typst Version: 0.15.1
TINYMIST=/path/to/tinymist npm run dev
```

The server starts one Tinymist LSP process per browser session and communicates
over stdio. It exposes no extra port. Idle sessions close after a few seconds.
Set `TINYMIST_DISABLE=1` to turn linting off.

Tinymist lints are best-effort static checks. The Typst compiler still stops at
the first runtime evaluation error, so Tinymist does not make all runtime
errors appear at once.

## Features

- Live SVG preview with fit/zoom controls, multi-page scrolling and last-good
  output while the document has errors.
- CodeMirror editor with Typst 0.15 highlighting, autocomplete, indentation,
  folding, syntax lint and optional Vim mode.
- Compiler diagnostics as squiggles, an issues badge and an issues panel with
  click-to-line, including diagnostics from imported files.
- Optional live Tinymist linting with source badges in the Issues panel.
- Multi-file editing with open-file tabs, imports, save and click-through
  diagnostics, plus outline, search and settings panels.
- Light, dark and system themes, persisted in the browser.
- PDF, PNG and SVG export; multi-page PNG/SVG exports are served as a ZIP.
- Local persistence and share links that encode the document in the URL hash.

## Architecture

```
React + CodeMirror 6 + SVG preview
        │  HTTP JSON + SSE diagnostics
        ▼
Node server  ──spawn──►  typst 0.15.1
      │
      └──stdio LSP──►  tinymist (optional)
```

The server compiles each request in a fresh temp directory:

```sh
typst compile --diagnostic-format short --root <tmp> main.typ 'page-{0p}.svg'
```

and returns the pages plus parsed diagnostics. `/api/export` recompiles to
PDF/PNG/SVG. The temp directory is always removed after the request.

## Tests

```sh
npm test          # compiler, diagnostics, sandbox and export tests
npm run test:e2e  # builds, starts the production server and drives Chromium
```

The E2E test uses `playwright-core` and an installed Chromium. Set
`CHROME_PATH` if the browser is not in the Playwright cache. The Tinymist lint
test and E2E check are skipped when `tinymist` is not installed.

## Known limits

- One data folder per server; no accounts, collaboration or templates.
- Preview pages are SVG images: document links and text selection are not
  interactive.
- Share links use base64 and encode only the active file, not the whole project;
  very large documents may exceed browser URL limits.
- Scroll-on-type, hover documentation and compiler version switching are not
  available.
- Tinymist lints do not bypass Typst’s first-error stop for runtime evaluation.
- `@preview` packages need network access on their first compile.

## License

MIT. See [LICENSE](./LICENSE).
