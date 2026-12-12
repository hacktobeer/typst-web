import type { Diagnostic } from "../lib/api";

type Props = { diagnostics: Diagnostic[]; onJump: (line: number, column?: number) => void };

export default function IssuesPanel({ diagnostics, onJump }: Props) {
  const errors = diagnostics.filter((item) => item.severity === "error").length;
  const warnings = diagnostics.length - errors;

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
      </div>
      <div className="issues-list">
        {diagnostics.map((diagnostic, index) => (
          <button
            type="button"
            className="issue-row"
            key={`${diagnostic.line}-${diagnostic.column}-${index}`}
            onClick={() => onJump(diagnostic.line, diagnostic.column)}
          >
            <span className={`severity-dot ${diagnostic.severity}`} />
            <span className="issue-body">
              <span className="issue-message">{diagnostic.message}</span>
              <span className="issue-location">
                {diagnostic.file}:{diagnostic.line}:{diagnostic.column}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
