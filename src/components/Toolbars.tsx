import MenuButton, { type MenuEntry } from "./Menu";
import {
  ChevronDownIcon,
  CommentIcon,
  DownloadIcon,
  FitIcon,
  PopupIcon,
  ShareIcon,
  SyncIcon,
} from "./icons";
import type { FormatCommand } from "../editor/commands";

const fonts = ["New Computer Modern", "Libertinus Serif", "DejaVu Sans", "Cascadia Mono"];

type EditorProps = {
  onCommand: (command: FormatCommand) => void;
  onFont: (font: string) => void;
  onSync: () => void;
  status: "ready" | "compiling" | "error";
  errors: number;
  elapsed: number | null;
  errorMessage?: string | null;
};

export function EditorToolbar({ onCommand, onFont, onSync, status, errors, elapsed, errorMessage }: EditorProps) {
  const fontEntries: MenuEntry[] = fonts.map((font) => ({ label: font, onClick: () => onFont(font) }));

  return (
    <div className="pane-toolbar editor-toolbar">
      <MenuButton items={fontEntries} triggerClassName="tool-button font-button" className="toolbar-menu">
        <span className="font-ag">Ag</span>
        <ChevronDownIcon size={10} />
      </MenuButton>
      <button type="button" className="tool-button" title="Toggle strong / bold text" aria-label="Toggle strong / bold text" onClick={() => onCommand("bold")}>
        <span className="tool-letter bold">B</span>
      </button>
      <button type="button" className="tool-button" title="Toggle emphasized / italic text" aria-label="Toggle emphasized / italic text" onClick={() => onCommand("italic")}>
        <span className="tool-letter italic">I</span>
      </button>
      <button type="button" className="tool-button" title="Toggle underlined text" aria-label="Toggle underlined text" onClick={() => onCommand("underline")}>
        <span className="tool-letter underline">U</span>
      </button>
      <span className="tool-separator" />
      <button type="button" className="tool-button" title="Change heading levels" aria-label="Change heading levels" onClick={() => onCommand("heading")}>
        <span className="tool-letter">H</span>
      </button>
      <button type="button" className="tool-button" title="Toggle list" aria-label="Toggle list" onClick={() => onCommand("list")}>
        <span className="tool-letter list-glyph">≡</span>
      </button>
      <button type="button" className="tool-button" title="Toggle enumeration" aria-label="Toggle enumeration" onClick={() => onCommand("enum")}>
        <span className="tool-letter enum-glyph">1.</span>
      </button>
      <span className="tool-separator" />
      <button type="button" className="tool-button" title="Toggle math mode" aria-label="Toggle math mode" onClick={() => onCommand("math")}>
        <span className="tool-letter">Σ</span>
      </button>
      <button type="button" className="tool-button" title="Toggle code block" aria-label="Toggle code block" onClick={() => onCommand("code")}>
        <span className="tool-letter code-glyph">&lt;&gt;</span>
      </button>
      <button type="button" className="tool-button" title="Insert Reference" aria-label="Insert Reference" onClick={() => onCommand("reference")}>
        <span className="tool-letter">@</span>
      </button>
      <button type="button" className="tool-button quiet" title="Add comment" aria-label="Add comment" onClick={() => onCommand("comment")}>
        <CommentIcon size={16} />
      </button>
      <div className="toolbar-spacer" />
      <span
        className={`compile-status ${status}`}
        title={
          status === "error"
            ? errorMessage || `${errors} error${errors === 1 ? "" : "s"}`
            : status === "compiling"
              ? "Compiling…"
              : `Ready${elapsed !== null ? ` · ${elapsed} ms` : ""}`
        }
        aria-label="Compiler status"
      >
        <span className="compile-dot" />
      </span>
      <button type="button" className="tool-button quiet" title="Scroll preview to cursor position" aria-label="Scroll preview to cursor position" onClick={onSync}>
        <SyncIcon size={16} />
      </button>
    </div>
  );
}

type PreviewProps = {
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: (mode: "fit-width" | "fit-height" | "fit-page") => void;
  onZoomTo: (value: number) => void;
  onShare: () => void;
  onExport: (format: "pdf" | "png" | "svg") => void;
  exporting: boolean;
};

export function PreviewToolbar({ scale, onZoomIn, onZoomOut, onFit, onZoomTo, onShare, onExport, exporting }: PreviewProps) {
  const percent = Math.round(scale * 100);
  const zoomItems: MenuEntry[] = [
    { label: "Fit to width", checked: false, onClick: () => onFit("fit-width") },
    { label: "Fit to height", onClick: () => onFit("fit-height") },
    { label: "Fit to page", onClick: () => onFit("fit-page") },
    { kind: "separator" },
    { label: "100%", onClick: () => onZoomTo(1) },
    { label: "75%", onClick: () => onZoomTo(0.75) },
    { label: "125%", onClick: () => onZoomTo(1.25) },
  ];

  const exportItems: MenuEntry[] = [
    { label: "PDF", shortcut: "Shift-Ctrl-S", onClick: () => onExport("pdf") },
    { label: "PNG", onClick: () => onExport("png") },
    { label: "SVG", onClick: () => onExport("svg") },
  ];

  return (
    <div className="pane-toolbar preview-toolbar">
      <button type="button" className="tool-button quiet" title="Scroll preview to cursor position" aria-label="Scroll preview to cursor position" disabled>
        <SyncIcon size={16} />
      </button>
      <span className="tool-separator" />
      <button type="button" className="tool-button" title="Zoom out" aria-label="Zoom out" onClick={onZoomOut}>−</button>
      <MenuButton items={zoomItems} triggerClassName="zoom-percent" className="zoom-menu">
        {percent}%
      </MenuButton>
      <button type="button" className="tool-button" title="Zoom in" aria-label="Zoom in" onClick={onZoomIn}>+</button>
      <button type="button" className="tool-button quiet" title="Fit to width" aria-label="Fit to width" onClick={() => onFit("fit-width")}>
        <FitIcon size={16} />
      </button>
      <button type="button" className="tool-button quiet" title="Show preview in popup" aria-label="Show preview in popup" disabled>
        <PopupIcon size={16} />
      </button>
      <div className="toolbar-spacer" />
      <button type="button" className="share-button" onClick={onShare}>
        <ShareIcon size={14} />
        <span>Share</span>
      </button>
      <button
        type="button"
        className="tool-button quick-export"
        title="Quick export (PDF)"
        aria-label="Quick export (PDF)"
        onClick={() => onExport("pdf")}
        disabled={exporting}
      >
        <DownloadIcon size={17} />
      </button>
      <MenuButton items={exportItems} triggerClassName="tool-button export-more" className="toolbar-menu">
        <ChevronDownIcon size={13} />
      </MenuButton>
    </div>
  );
}
