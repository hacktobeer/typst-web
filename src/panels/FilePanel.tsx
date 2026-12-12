import { FileIcon } from "../components/icons";

type Props = { title: string; onNew: () => void; onUpload: () => void; onSelect: () => void };

export default function FilePanel({ title, onNew, onUpload, onSelect }: Props) {
  return (
    <div className="panel-stack">
      <div className="file-list">
        <button type="button" className="file-row active" onClick={onSelect}>
          <FileIcon size={15} />
          <span>{title.toLowerCase().endsWith(".typ") ? title : "main.typ"}</span>
        </button>
      </div>
      <div className="panel-actions">
        <button type="button" className="panel-button" onClick={onNew}>New file</button>
        <button type="button" className="panel-button" onClick={onUpload}>Upload file</button>
      </div>
      <p className="panel-note">The playground is a single-file document. Uploading replaces the current source.</p>
    </div>
  );
}
