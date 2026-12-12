import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { EditorView } from "@codemirror/view";
import { redo, selectAll, undo } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import EditorPane from "./editor/EditorPane";
import FileTabs from "./components/FileTabs";
import PreviewPane, { type Zoom } from "./preview/PreviewPane";
import Rail, { type Panel } from "./components/Rail";
import SidePanel from "./panels/SidePanel";
import { defaultSettings, type EditorSettings } from "./lib/settings";
import TopBar from "./components/TopBar";
import { EditorToolbar, PreviewToolbar } from "./components/Toolbars";
import type { MenuEntry } from "./components/Menu";
import { compile, compilerInfo, exportDocument, listProjectFiles, readProjectFile, saveProjectFile, sendLint, subscribeLint, type Diagnostic, type Page, type TinymistInfo } from "./lib/api";
import { applyCommand, type FormatCommand, insertFont } from "./editor/commands";
import { copyShareLink, readShareHash } from "./lib/share";
import { sample } from "./sample";

type Theme = "light" | "dark" | "system";
type ViewMode = "both" | "editor" | "preview";
type Orientation = "vertical" | "horizontal";

const SPEED = 0.1;
const MAX_UPLOAD = 2 * 1024 * 1024;

function readTheme(): Theme {
  try {
    return (localStorage.getItem("typst-web-theme") as Theme | null) ?? "light";
  } catch {
    return "light";
  }
}

type Persisted = {
  source?: string;
  title?: string;
  activePath?: string | null;
  openPaths?: string[];
  openFiles?: Record<string, string>;
  savedFiles?: Record<string, string>;
  settings?: Partial<EditorSettings>;
  split?: number;
  viewMode?: ViewMode;
  orientation?: Orientation;
  showToolbar?: boolean;
  panel?: Panel | null;
  zoom?: Zoom;
};

function loadPersisted(): Persisted | null {
  try {
    const raw = localStorage.getItem("typst-web-state");
    return raw ? (JSON.parse(raw) as Persisted) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [persisted] = useState(loadPersisted);
  const [shared] = useState(() => readShareHash());
  const initialActivePath = shared ? null : persisted?.activePath ?? null;
  const initialOpenFiles = shared ? {} : persisted?.openFiles ?? {};
  const initialSavedFiles = shared ? {} : persisted?.savedFiles ?? {};
  const initialOpenPaths = shared ? [] : persisted?.openPaths ?? [];
  const [source, setSource] = useState(
    shared ?? (initialActivePath ? initialOpenFiles[initialActivePath] : persisted?.source) ?? sample,
  );
  const [title, setTitle] = useState(shared ? "Shared document" : persisted?.title ?? "Typst Playground");
  const [pages, setPages] = useState<Page[]>([]);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [status, setStatus] = useState<"idle" | "compiling">("compiling");
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState("…");
  const [tinymist, setTinymist] = useState<TinymistInfo | null>(null);
  const [lintDiagnostics, setLintDiagnostics] = useState<Diagnostic[]>([]);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const [panel, setPanel] = useState<Panel | null>(persisted?.panel ?? null);
  const [showToolbar, setShowToolbar] = useState(persisted?.showToolbar ?? true);
  const [viewMode, setViewMode] = useState<ViewMode>(persisted?.viewMode ?? "both");
  const [orientation, setOrientation] = useState<Orientation>(persisted?.orientation ?? "vertical");
  const [split, setSplit] = useState(persisted?.split ?? 0.49);
  const [settings, setSettings] = useState<EditorSettings>({ ...defaultSettings, ...persisted?.settings });
  const [workspaceSize, setWorkspaceSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState<Zoom>(persisted?.zoom ?? { mode: "fit-width" });
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 760px)").matches);
  const [mobileView, setMobileView] = useState<"editor" | "preview">("editor");
  const [scale, setScale] = useState(1);
  const [renameRequest, setRenameRequest] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fileRoot, setFileRoot] = useState("");
  const [fileList, setFileList] = useState<string[]>([]);
  const [activePath, setActivePath] = useState<string | null>(initialActivePath);
  const [openPaths, setOpenPaths] = useState<string[]>(initialOpenPaths);
  const [openFiles, setOpenFiles] = useState<Record<string, string>>(initialOpenFiles);
  const [savedFiles, setSavedFiles] = useState<Record<string, string>>(initialSavedFiles);
  const [docKey, setDocKey] = useState(0);
  const allowSave = useRef(!shared);
  const pageCache = useRef(new Map<string, Page>());
  const editorView = useRef<EditorView | null>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | null>(null);
  const activePathRef = useRef<string | null>(null);
  const pendingJump = useRef<{ line: number; column: number } | null>(null);
  const lintSession = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `lint-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const lintVersion = useRef(0);

  const resolvedTheme = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    try {
      localStorage.setItem("typst-web-theme", theme);
    } catch {
      // Storage can be blocked or full; the in-memory theme still works.
    }
  }, [resolvedTheme, theme]);

  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const update = () => setIsMobile(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!shared) return;
    history.replaceState(null, "", location.pathname + location.search);
  }, [shared]);

  useEffect(() => {
    if (!allowSave.current) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          "typst-web-state",
          JSON.stringify({ source, title, activePath, openPaths, openFiles, savedFiles, settings, split, viewMode, orientation, showToolbar, panel, zoom }),
        );
      } catch {
        // Storage can be full or unavailable; the document still works in memory.
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [source, title, activePath, openPaths, openFiles, savedFiles, settings, split, viewMode, orientation, showToolbar, panel, zoom]);

  useEffect(() => {
    compilerInfo()
      .then((info) => {
        setVersion(info.typstVersion);
        setTinymist(info.tinymist);
      })
      .catch(() => setVersion("unavailable"));
  }, []);

  useEffect(() => {
    const element = workspace.current;
    if (!element) return;
    const measure = () => setWorkspaceSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const entryFile = activePath ?? "main.typ";

  useEffect(() => {
    const controller = new AbortController();
    setStatus("compiling");
    const timer = window.setTimeout(async () => {
      try {
        const projectFiles = { ...openFiles, [entryFile]: source };
        const result = await compile(entryFile, projectFiles, controller.signal, [...pageCache.current.keys()]);
        if (controller.signal.aborted) return;
        setDiagnostics(result.diagnostics);
        setElapsed(result.elapsedMs);
        const firstError = result.diagnostics.find((item) => item.severity === "error");
        if (!firstError) {
          const merged: Page[] = result.pages.flatMap((page) => {
            if (page.svg) return [{ ...page, svg: page.svg }];
            const cached = pageCache.current.get(page.hash);
            return cached ? [{ ...cached, ...page, svg: cached.svg }] : [];
          });
          if (merged.length > 0) {
            pageCache.current = new Map(merged.map((page) => [page.hash, page]));
            setPages(merged);
          }
        }
        setError(firstError?.message ?? null);
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        if (!controller.signal.aborted) setStatus("idle");
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [source, openFiles, activePath, entryFile]);

  const mergedDiagnostics = useMemo(() => {
    const merged = new Map<string, Diagnostic>();
    for (const diagnostic of diagnostics) {
      const key = `${diagnostic.file}:${diagnostic.line}:${diagnostic.column}:${diagnostic.severity}:${diagnostic.message}`;
      merged.set(key, { ...diagnostic, source: "typst" });
    }
    for (const diagnostic of lintDiagnostics) {
      const key = `${diagnostic.file}:${diagnostic.line}:${diagnostic.column}:${diagnostic.severity}:${diagnostic.message}`;
      if (!merged.has(key)) merged.set(key, diagnostic);
    }
    return [...merged.values()].sort((a, b) => a.line - b.line || a.column - b.column);
  }, [diagnostics, lintDiagnostics]);

  const activeFile = activePath ?? "main.typ";
  const editorDiagnostics = useMemo(
    () =>
      mergedDiagnostics.filter(
        (diagnostic) => (diagnostic.file || activeFile).replace(/\\/g, "/") === activeFile,
      ),
    [mergedDiagnostics, activeFile],
  );
  const dirtyPaths = useMemo(
    () => new Set(openPaths.filter((path) => openFiles[path] !== savedFiles[path])),
    [openPaths, openFiles, savedFiles],
  );

  const errors = mergedDiagnostics.filter((item) => item.severity === "error");
  const compileStatus = status === "compiling" ? "compiling" : error || errors.length ? "error" : "ready";

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    if (!tinymist) return;
    return subscribeLint(lintSession.current, (event) => {
      if (event.version < lintVersion.current) return;
      setLintDiagnostics(event.diagnostics);
    });
  }, [tinymist]);

  useEffect(() => {
    if (!tinymist) return;
    const timer = window.setTimeout(() => {
      lintVersion.current += 1;
      setLintDiagnostics([]);
      const projectFiles = { ...openFiles, [entryFile]: source };
      void sendLint(lintSession.current, entryFile, projectFiles, lintVersion.current).catch(() => {
        setTinymist(null);
        setLintDiagnostics([]);
        notify("Tinymist linting is unavailable.");
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [source, openFiles, activePath, entryFile, tinymist, notify]);

  activePathRef.current = activePath;

  const handleSourceChange = useCallback((next: string) => {
    allowSave.current = true;
    const path = activePathRef.current;
    if (path) setOpenFiles((current) => ({ ...current, [path]: next }));
    setSource(next);
  }, []);

  const refreshFiles = useCallback(async () => {
    try {
      const result = await listProjectFiles();
      setFileRoot(result.root);
      setFileList(result.files);
    } catch {
      // The file API is optional; the editor still works with the sample.
    }
  }, []);

  useEffect(() => {
    void refreshFiles();
  }, [refreshFiles]);

  const openFile = useCallback(
    async (path: string) => {
      try {
        let content = openFiles[path];
        if (content === undefined) {
          content = (await readProjectFile(path)).content;
          setOpenFiles((current) => ({ ...current, [path]: content! }));
          setSavedFiles((current) => ({ ...current, [path]: content! }));
        }
        setOpenPaths((current) => (current.includes(path) ? current : [...current, path]));
        allowSave.current = true;
        setActivePath(path);
        setSource(content);
        setTitle(path);
        return true;
      } catch (reason) {
        notify(reason instanceof Error ? reason.message : "Could not open file.");
        return false;
      }
    },
    [openFiles, notify],
  );

  const closeFile = useCallback(
    (path: string) => {
      if (openFiles[path] !== savedFiles[path] && !window.confirm(`Close ${path} with unsaved changes?`)) return;
      const remaining = openPaths.filter((item) => item !== path);
      if (activePathRef.current === path) {
        const fallback = remaining[remaining.length - 1] ?? null;
        setActivePath(fallback);
        setSource(fallback ? openFiles[fallback] : sample);
        setTitle(fallback ?? "Typst Playground");
      }
      setOpenPaths(remaining);
      setOpenFiles((current) => {
        const next = { ...current };
        delete next[path];
        return next;
      });
      setSavedFiles((current) => {
        const next = { ...current };
        delete next[path];
        return next;
      });
    },
    [openFiles, savedFiles, openPaths],
  );

  const setActiveDocument = (path: string | null, content: string, nextTitle: string) => {
    allowSave.current = true;
    setActivePath(path);
    setSource(content);
    setTitle(nextTitle);
    setDocKey((value) => value + 1);
  };

  const canReplace = () => source === sample || window.confirm("Replace the current document?");

  const newFile = () => {
    if (!canReplace()) return;
    setActiveDocument(null, sample, "Typst Playground");
    setDiagnostics([]);
    notify("New document");
  };

  const upload = () => fileInput.current?.click();

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD) {
      notify("File is larger than 2 MB.");
      return;
    }
    if (!canReplace()) return;
    const text = await file.text();
    setActiveDocument(null, text, file.name.replace(/\.typ$/i, ""));
  };

  const runView = (fn: (view: EditorView) => void) => {
    const view = editorView.current;
    if (view) fn(view);
  };

  const command = (value: FormatCommand) => runView((view) => applyCommand(view, value));
  const font = (value: string) => runView((view) => insertFont(view, value));

  const saveActive = useCallback(async () => {
    let path = activePathRef.current;
    if (!path) {
      const entered = window.prompt("Save as", "main.typ");
      if (!entered) return;
      path = entered.trim();
      if (!path) return;
      if (!path.toLowerCase().endsWith(".typ")) path += ".typ";
    }
    try {
      await saveProjectFile(path, source);
      setOpenFiles((current) => ({ ...current, [path]: source }));
      setSavedFiles((current) => ({ ...current, [path]: source }));
      setOpenPaths((current) => (current.includes(path) ? current : [...current, path]));
      if (activePathRef.current !== path) {
        setActivePath(path);
        setTitle(path);
      }
      await refreshFiles();
      notify("File saved");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Could not save file.");
    }
  }, [source, notify, refreshFiles]);

  const exportAs = async (format: "pdf" | "png" | "svg") => {
    if (exporting) return;
    setExporting(true);
    try {
      const projectFiles = { ...openFiles, [entryFile]: source };
      await exportDocument(entryFile, projectFiles, format);
      notify(`Exported ${format.toUpperCase()}`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const share = async () => {
    await copyShareLink(source);
    notify("Share link copied");
  };

  const copySelection = async (cut: boolean) => {
    const view = editorView.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    const text = view.state.sliceDoc(from, to);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard access can be denied; the editor still supports native shortcuts.
    }
    if (cut && text) view.dispatch({ changes: { from, to, insert: "" } });
    view.focus();
  };

  const paste = async () => {
    const view = editorView.current;
    if (!view) return;
    try {
      const text = await navigator.clipboard.readText();
      view.dispatch(view.state.replaceSelection(text));
      view.focus();
    } catch {
      notify("Clipboard access was denied");
    }
  };

  const jumpInView = (view: EditorView, line: number, column: number) => {
    const lineInfo = view.state.doc.line(Math.min(Math.max(line, 1), view.state.doc.lines));
    const position = Math.min(lineInfo.from + Math.max(column - 1, 0), lineInfo.to);
    view.dispatch({ selection: { anchor: position }, scrollIntoView: true });
    view.focus();
  };

  const jumpTo = async (line: number, column = 1, file?: string) => {
    const target = (file ?? activePathRef.current ?? "main.typ").replace(/\\/g, "/");
    if (target !== (activePathRef.current ?? "main.typ")) {
      pendingJump.current = { line, column };
      const opened = await openFile(target);
      if (!opened) pendingJump.current = null;
      return;
    }
    const view = editorView.current;
    if (view) jumpInView(view, line, column);
  };

  const updateSettings = (patch: Partial<EditorSettings>) => setSettings((current) => ({ ...current, ...patch }));

  const zoomIn = () => setZoom({ mode: "custom", value: Math.min(4, Math.round((scale + SPEED) * 100) / 100) });
  const zoomOut = () => setZoom({ mode: "custom", value: Math.max(0.1, Math.round((scale - SPEED) * 100) / 100) });

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const element = workspace.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const move = (pointer: PointerEvent) => {
      const ratio =
        orientation === "vertical"
          ? (pointer.clientX - rect.left) / rect.width
          : (pointer.clientY - rect.top) / rect.height;
      setSplit(Math.min(0.8, Math.max(0.2, ratio)));
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  const keyboard = useRef<(event: KeyboardEvent) => void>(() => {});
  keyboard.current = (event) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && event.shiftKey && key === "s") {
      event.preventDefault();
      void exportAs("pdf");
    } else if (mod && key === "s") {
      event.preventDefault();
      void saveActive();
    } else if (mod && event.shiftKey && key === "n") {
      event.preventDefault();
      newFile();
    } else if (mod && key === "o") {
      event.preventDefault();
      upload();
    } else if (event.key === "F2") {
      event.preventDefault();
      setRenameRequest((value) => value + 1);
    } else if (mod && (event.key === "+" || event.key === "=")) {
      event.preventDefault();
      zoomIn();
    } else if (mod && event.key === "-") {
      event.preventDefault();
      zoomOut();
    }
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyboard.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const fileMenu: MenuEntry[] = [
    { label: "New file", shortcut: "Shift-Ctrl-N", onClick: newFile },
    { label: "Upload file", shortcut: "Ctrl-O", onClick: upload },
    { label: "Rename file", shortcut: "F2", onClick: () => setRenameRequest((value) => value + 1) },
    { label: "Save file", shortcut: "Ctrl-S", onClick: () => void saveActive() },
    { label: "Package project", pro: true, disabled: true },
    { kind: "separator" },
    { label: "Quick export PDF", shortcut: "Shift-Ctrl-S", onClick: () => void exportAs("pdf") },
    {
      label: "Export as",
      submenu: [
        { label: "PDF", onClick: () => void exportAs("pdf") },
        { label: "PNG", onClick: () => void exportAs("png") },
        { label: "SVG", onClick: () => void exportAs("svg") },
      ],
    },
    { label: "Download ZIP", disabled: true },
  ];

  const editMenu: MenuEntry[] = [
    { label: "Undo", shortcut: "Ctrl-Z", onClick: () => runView(undo) },
    { label: "Redo", shortcut: "Shift-Ctrl-Z", onClick: () => runView(redo) },
    { kind: "separator" },
    { label: "Cut", shortcut: "Ctrl-X", onClick: () => void copySelection(true) },
    { label: "Copy", shortcut: "Ctrl-C", onClick: () => void copySelection(false) },
    { label: "Paste", shortcut: "Ctrl-V", onClick: () => void paste() },
    { kind: "separator" },
    { label: "Select all", shortcut: "Ctrl-A", onClick: () => runView(selectAll) },
    { kind: "separator" },
    { label: "Find", shortcut: "Ctrl-F", onClick: () => runView(openSearchPanel) },
    { label: "Find and replace", shortcut: "Ctrl-H", onClick: () => runView(openSearchPanel) },
  ];

  const viewMenu: MenuEntry[] = [
    { label: "File panel", checked: panel === "file", onClick: () => setPanel((value) => (value === "file" ? null : "file")) },
    { label: "Search panel", checked: panel === "search", onClick: () => setPanel((value) => (value === "search" ? null : "search")) },
    { label: "Outline panel", checked: panel === "outline", onClick: () => setPanel((value) => (value === "outline" ? null : "outline")) },
    { label: "Improve panel", shortcut: "Ctrl-Alt-3", pro: true, disabled: true },
    { label: "Settings panel", checked: panel === "settings", onClick: () => setPanel((value) => (value === "settings" ? null : "settings")) },
    { kind: "separator" },
    { label: "Show collaborator cursors", disabled: true },
    { label: "Show toolbar", checked: showToolbar, onClick: () => setShowToolbar((value) => !value) },
    { label: "Scroll on type", disabled: true },
    { label: "Wrap lines", checked: settings.wrap, onClick: () => updateSettings({ wrap: !settings.wrap }) },
    { kind: "separator" },
    { label: "Split views vertically", checked: orientation === "vertical", onClick: () => setOrientation("vertical") },
    { label: "Split views horizontally", checked: orientation === "horizontal", onClick: () => setOrientation("horizontal") },
    { kind: "separator" },
    {
      label: "Theme",
      submenu: [
        { label: "Light", checked: theme === "light", onClick: () => setTheme("light") },
        { label: "Dark", checked: theme === "dark", onClick: () => setTheme("dark") },
        { label: "System", checked: theme === "system", onClick: () => setTheme("system") },
      ],
    },
    { label: "Only show editor", checked: viewMode === "editor", onClick: () => setViewMode("editor") },
    { label: "Only show preview", checked: viewMode === "preview", onClick: () => setViewMode("preview") },
    { label: "Show both panels", checked: viewMode === "both", onClick: () => setViewMode("both") },
    { label: "Show preview in popup", disabled: true },
    { kind: "separator" },
    { label: "Zoom in", shortcut: "Ctrl-+", onClick: zoomIn },
    { label: "Zoom out", shortcut: "Ctrl--", onClick: zoomOut },
    { label: "Fit to width", onClick: () => setZoom({ mode: "fit-width" }) },
    { label: "Fit to height", onClick: () => setZoom({ mode: "fit-height" }) },
    { label: "Fit to page", onClick: () => setZoom({ mode: "fit-page" }) },
    { kind: "separator" },
    { label: "Present", pro: true, disabled: true },
    { label: "Simulate color blindness", disabled: true },
  ];

  const helpMenu: MenuEntry[] = [
    { label: "Typst documentation", onClick: () => window.open("https://typst.app/docs/", "_blank") },
    { label: "Typst Universe", onClick: () => window.open("https://typst.app/universe", "_blank") },
    { kind: "separator" },
    { label: "About typst-web", onClick: () => notify(`typst-web · Typst ${version}`) },
  ];

  const both = viewMode === "both" && !isMobile;
  const panesView = isMobile ? mobileView : viewMode;
  const panelWidth = panel && !isMobile ? 252 : 0;
  const editorStyle: CSSProperties | undefined = both
    ? orientation === "vertical"
      ? {
          width: workspaceSize.width
            ? Math.max(220, workspaceSize.width * split - panelWidth - 4)
            : panel
              ? "calc(49% - 256px)"
              : "calc(49% - 4px)",
        }
      : { height: workspaceSize.height ? Math.max(160, workspaceSize.height * split - 4) : "49%" }
    : undefined;
  const appStyle = {
    "--editor-font-size": `${settings.fontSize}px`,
    "--editor-font": settings.fontFamily,
  } as CSSProperties;

  return (
    <div className="app" style={appStyle}>
      <Rail panel={panel} issues={errors.length} onPanel={(next) => setPanel((value) => (value === next ? null : next))} />
      <div className="app-main">
        <TopBar
          title={title}
          onTitle={setTitle}
          renameRequest={renameRequest}
          menus={{ file: fileMenu, edit: editMenu, view: viewMenu, help: helpMenu }}
        />
        <Rail panel={panel} issues={errors.length} onPanel={(next) => setPanel((value) => (value === next ? null : next))} mobile />
        <div className="mobile-tabs">
          <button
            type="button"
            className={`mobile-tab${mobileView === "editor" ? " active" : ""}`}
            onClick={() => { setPanel(null); setMobileView("editor"); }}
          >
            Code
          </button>
          <button
            type="button"
            className={`mobile-tab${mobileView === "preview" ? " active" : ""}`}
            onClick={() => { setPanel(null); setMobileView("preview"); }}
          >
            Preview
          </button>
        </div>
        <div className="workspace" ref={workspace}>
          {panel && (
            <SidePanel
              panel={panel}
              source={source}
              title={title}
              fileRoot={fileRoot}
              fileList={fileList}
              activePath={activePath}
              onOpenFile={(path) => void openFile(path)}
              onRefreshFiles={() => void refreshFiles()}
              onSaveFile={() => void saveActive()}
              diagnostics={mergedDiagnostics}
              settings={settings}
              version={version}
              tinymist={tinymist}
              onClose={() => setPanel(null)}
              onJump={jumpTo}
              onSettings={updateSettings}
              onNew={newFile}
              onUpload={upload}
            />
          )}
          <div className="panes" data-orientation={isMobile ? "vertical" : orientation} data-view={panesView}>
          {viewMode !== "preview" && (
            <section className="editor-pane" style={editorStyle}>
              {showToolbar && (
                <EditorToolbar
                  onCommand={command}
                  onFont={font}
                  onSync={() => notify("Scroll sync needs compiler source mapping.")}
                  status={compileStatus}
                  errors={errors.length}
                  elapsed={elapsed}
                  errorMessage={error}
                />
              )}
              <FileTabs
                paths={openPaths}
                activePath={activePath}
                dirty={dirtyPaths}
                onSelect={(path) => void openFile(path)}
                onClose={closeFile}
              />
              <EditorPane
                key={`${activePath ?? "untitled"}:${docKey}`}
                initialSource={source}
                diagnostics={editorDiagnostics}
                wrap={settings.wrap}
                lineNumbers={settings.lineNumbers}
                vimMode={settings.vim}
                spellcheck={settings.spellcheck}
                onChange={handleSourceChange}
                onView={(view) => {
                  editorView.current = view;
                  const pending = pendingJump.current;
                  if (view && pending) {
                    pendingJump.current = null;
                    jumpInView(view, pending.line, pending.column);
                  }
                }}
              />
            </section>
          )}
          {both && (
            <div
              className="splitter"
              role="separator"
              aria-orientation={orientation}
              onPointerDown={startResize}
            >
              <span />
            </div>
          )}
          {viewMode !== "editor" && (
            <section className="preview-pane">
              {showToolbar && (
                <PreviewToolbar
                  scale={scale}
                  onZoomIn={zoomIn}
                  onZoomOut={zoomOut}
                  onFit={(mode) => setZoom({ mode })}
                  onZoomTo={(value) => setZoom({ mode: "custom", value })}
                  onShare={() => void share()}
                  onExport={(format) => void exportAs(format)}
                  exporting={exporting}
                />
              )}
              <PreviewPane
                pages={pages}
                compiling={status === "compiling"}
                zoom={zoom}
                onScale={setScale}
              />
            </section>
          )}
          </div>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
      <input ref={fileInput} type="file" accept=".typ,text/plain" hidden onChange={(event) => void onFile(event)} />
    </div>
  );
}
