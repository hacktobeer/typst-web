import type { Diagnostic } from "../lib/api";

type Props = { diagnostics: Diagnostic[]; onJump: (line: number, column?: number, file?: string) => void };

export default function IssuesPanel({ diagnostics, onJump }: Props) {
  const errors = diagnostics.filter((item) => item.severity === "error").length;
  const warnings = diagnostics.filter((item) => item.severity === "warning").length;
  const infos = diagnostics.length - errors - warnings;

  if (diagnostics.length === 0) {
    return (
      <div className="panel-stack">
        <p className="panel-note">No issues. The document compiled cleanly.</p>
      </div>
    );
  }

  return (
    <div className="panel-stack">
      <div className="issues-summary">
        <span className="severity-dot error" /> {errors} error{errors === 1 ? "" : "s"}
        <span className="summary-gap" />
        <span className="severity-dot warning" /> {warnings} warning{warnings === 1 ? "" : "s"}
        {infos > 0 && (
          <>
            <span className="summary-gap" />
            <span className="severity-dot info" /> {infos} info
          </>
        )}
      </div>
      <div className="issues-list">
        {diagnostics.map((diagnostic, index) => (
          <button
            type="button"
            className="issue-row"
            key={`${diagnostic.line}-${diagnostic.column}-${index}`}
            onClick={() => onJump(diagnostic.line, diagnostic.column, diagnostic.file)}
          >
            <span className={`severity-dot ${diagnostic.severity}`} />
            <span className="issue-body">
              <span className="issue-message">{diagnostic.message}</span>
              <span className="issue-location">
                {diagnostic.file}:{diagnostic.line}:{diagnostic.column}
                <span className={`issue-source ${diagnostic.source ?? "typst"}`}>
                  {diagnostic.source ?? "typst"}
                </span>
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
