type Props = {
  paths: string[];
  activePath: string | null;
  dirty: Set<string>;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
};

export default function FileTabs({ paths, activePath, dirty, onSelect, onClose }: Props) {
  if (paths.length === 0) return null;
  return (
    <div className="file-tabs" role="tablist" aria-label="Open files">
      {paths.map((path) => (
        <div className={`file-tab${activePath === path ? " active" : ""}`} key={path}>
          <button
            type="button"
            className="file-tab-name"
            role="tab"
            aria-selected={activePath === path}
            title={path}
            onClick={() => onSelect(path)}
          >
            {dirty.has(path) && <span className="file-tab-dirty" aria-label="Unsaved changes" />}
            <span>{path}</span>
          </button>
          <button
            type="button"
            className="file-tab-close"
            aria-label={`Close ${path}`}
            onClick={() => onClose(path)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
