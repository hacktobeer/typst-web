import type { Panel } from "../components/Rail";
import type { Diagnostic, TinymistInfo } from "../lib/api";
import type { EditorSettings } from "../lib/settings";
import FilePanel from "./FilePanel";
import IssuesPanel from "./IssuesPanel";
import OutlinePanel from "./OutlinePanel";
import SearchPanel from "./SearchPanel";
import SettingsPanel from "./SettingsPanel";

type Props = {
  panel: Panel;
  source: string;
  title: string;
  fileRoot: string;
  fileList: string[];
  activePath: string | null;
  onOpenFile: (path: string) => void;
  onRefreshFiles: () => void;
  onSaveFile: () => void;
  diagnostics: Diagnostic[];
  settings: EditorSettings;
  version: string;
  tinymist: TinymistInfo | null;
  onClose: () => void;
  onJump: (line: number, column?: number, file?: string) => void;
  onSettings: (patch: Partial<EditorSettings>) => void;
  onNew: () => void;
  onUpload: () => void;
};

const titles: Record<Panel, string> = {
  file: "Files",
  search: "Search",
  outline: "Outline",
  issues: "Issues",
  settings: "Settings",
};

export default function SidePanel(props: Props) {
  const { panel, onClose } = props;
  return (
    <aside className="side-panel">
      <header className="side-panel-header">
        <span>{titles[panel]}</span>
        <button type="button" className="panel-close" onClick={onClose} aria-label="Close panel">×</button>
      </header>
      <div className="side-panel-body">
        {panel === "file" && (
          <FilePanel
            root={props.fileRoot}
            files={props.fileList}
            activePath={props.activePath}
            onOpen={props.onOpenFile}
            onRefresh={props.onRefreshFiles}
            onSave={props.onSaveFile}
            onNew={props.onNew}
            onUpload={props.onUpload}
          />
        )}
        {panel === "outline" && <OutlinePanel source={props.source} onJump={props.onJump} />}
        {panel === "issues" && <IssuesPanel diagnostics={props.diagnostics} onJump={props.onJump} />}
        {panel === "search" && <SearchPanel source={props.source} onJump={props.onJump} />}
        {panel === "settings" && (
          <SettingsPanel
            settings={props.settings}
            version={props.version}
            tinymist={props.tinymist}
            onChange={props.onSettings}
          />
        )}
      </div>
    </aside>
  );
}
