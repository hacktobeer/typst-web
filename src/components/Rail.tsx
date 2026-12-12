import {
  FileIcon,
  HelpIcon,
  IssuesIcon,
  LinkIcon,
  OutlineIcon,
  SearchIcon,
  SettingsIcon,
} from "./icons";

export type Panel = "file" | "search" | "outline" | "issues" | "settings";

type Props = {
  panel: Panel | null;
  issues: number;
  onPanel: (panel: Panel) => void;
  mobile?: boolean;
};

function RailButton({
  label,
  active,
  badge,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  badge?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`rail-button${active ? " active" : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
      {badge ? <span className="rail-badge">{badge}</span> : null}
    </button>
  );
}

export default function Rail({ panel, issues, onPanel, mobile = false }: Props) {
  return (
    <nav className={`rail${mobile ? " rail-mobile" : ""}`} aria-label="Workspace">
      <a className="rail-logo" href="https://typst.app" target="_blank" rel="noreferrer" title="Typst">
        t
      </a>
      <div className="rail-group">
        <RailButton label="Explore files" active={panel === "file"} onClick={() => onPanel("file")}>
          <FileIcon />
        </RailButton>
        <RailButton label="Search" active={panel === "search"} onClick={() => onPanel("search")}>
          <SearchIcon />
        </RailButton>
        <RailButton label="Show outline" active={panel === "outline"} onClick={() => onPanel("outline")}>
          <OutlineIcon />
        </RailButton>
        <RailButton
          label="See issues and suggestions"
          active={panel === "issues"}
          badge={issues}
          onClick={() => onPanel("issues")}
        >
          <IssuesIcon />
        </RailButton>
        <RailButton label="Open settings" active={panel === "settings"} onClick={() => onPanel("settings")}>
          <SettingsIcon />
        </RailButton>
        <a
          className="rail-button"
          href="https://typst.app/universe"
          target="_blank"
          rel="noreferrer"
          aria-label="Typst Universe"
          title="Typst Universe"
        >
          <LinkIcon />
        </a>
        <a
          className="rail-button"
          href="https://typst.app/docs/"
          target="_blank"
          rel="noreferrer"
          aria-label="Help"
          title="Help"
        >
          <HelpIcon />
        </a>
      </div>
      <div className="rail-wordmark" aria-hidden="true">
        typst
      </div>
    </nav>
  );
}
