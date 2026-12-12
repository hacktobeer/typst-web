import { useMemo } from "react";

type Props = { source: string; onJump: (line: number, column?: number) => void };

export default function OutlinePanel({ source, onJump }: Props) {
  const headings = useMemo(() => {
    return source.split("\n").flatMap((text, index) => {
      const match = /^(=+)\s+(.+?)\s*$/.exec(text);
      if (!match) return [];
      return [{ level: match[1].length, text: match[2].replace(/\s*<[^>]+>$/, ""), line: index + 1 }];
    });
  }, [source]);

  if (headings.length === 0) return <p className="panel-note">No headings yet. Start a line with <code>=</code> to add one.</p>;

  return (
    <div className="outline-list">
      {headings.map((heading) => (
        <button
          type="button"
          key={`${heading.line}-${heading.text}`}
          className="outline-row"
          style={{ paddingLeft: 8 + (heading.level - 1) * 14 }}
          onClick={() => onJump(heading.line)}
          title={`Line ${heading.line}`}
        >
          <span className="outline-text">{heading.text}</span>
        </button>
      ))}
    </div>
  );
}
