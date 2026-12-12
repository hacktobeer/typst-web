import { useMemo, useState } from "react";

type Props = { source: string; onJump: (line: number, column?: number) => void };

export default function SearchPanel({ source, onJump }: Props) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return source
      .split("\n")
      .flatMap((text, index) => {
        const column = text.toLowerCase().indexOf(needle);
        return column === -1 ? [] : [{ line: index + 1, column: column + 1, text }];
      })
      .slice(0, 100);
  }, [source, query]);

  return (
    <div className="panel-stack">
      <input
        className="panel-input"
        autoFocus
        placeholder="Search document…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {query && <p className="panel-note">{results.length === 0 ? "No matches." : `${results.length} match${results.length === 1 ? "" : "es"}`}</p>}
      <div className="search-list">
        {results.map((result) => {
          const start = result.column - 1;
          const end = start + query.trim().length;
          return (
            <button
              type="button"
              className="search-row"
              key={`${result.line}-${result.column}`}
              onClick={() => onJump(result.line, result.column)}
            >
              <span className="search-line">{result.line}</span>
              <span className="search-text">
                {result.text.slice(0, start)}
                <mark>{result.text.slice(start, end)}</mark>
                {result.text.slice(end)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
