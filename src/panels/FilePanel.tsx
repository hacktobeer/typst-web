import { FileIcon } from "../components/icons";

type Props = {
  root: string;
  files: string[];
  activePath: string | null;
  onOpen: (path: string) => void;
  onRefresh: () => void;
  onSave: () => void;
  onNew: () => void;
  onUpload: () => void;
};

export default function FilePanel({ root, files, activePath, onOpen, onRefresh, onSave, onNew, onUpload }: Props) {
  return (
    <div className="panel-stack">
      <div className="file-root" title={root}>
        {root || "No data folder"}
      </div>
      <div className="file-list">
        {files.length === 0 ? (
          <p className="panel-note">No .typ files in this folder.</p>
        ) : (
          files.map((file) => (
            <button
              type="button"
              className={`file-row${activePath === file ? " active" : ""}`}
              key={file}
              onClick={() => onOpen(file)}
              title={file}
            >
              <FileIcon size={15} />
              <span>{file}</span>
            </button>
          ))
        )}
      </div>
      <div className="panel-actions">
        <button type="button" className="panel-button" onClick={onNew}>New file</button>
        <button type="button" className="panel-button" onClick={onUpload}>Upload file</button>
        <button type="button" className="panel-button" onClick={onSave}>Save</button>
        <button type="button" className="panel-button" onClick={onRefresh}>Refresh</button>
      </div>
      <p className="panel-note">
        Files come from the server's data folder. Only <code>.typ</code> files are listed.
      </p>
    </div>
  );
}
