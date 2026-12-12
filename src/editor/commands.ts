import type { EditorView } from "@codemirror/view";

export type FormatCommand =
  | "bold"
  | "italic"
  | "underline"
  | "heading"
  | "list"
  | "enum"
  | "math"
  | "code"
  | "reference"
  | "comment";

function selection(view: EditorView) {
  return view.state.selection.main;
}

function wrap(view: EditorView, left: string, right: string, placeholder: string) {
  const { from, to } = selection(view);
  const text = view.state.sliceDoc(from, to) || placeholder;
  const insert = left + text + right;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + left.length, head: from + left.length + text.length },
  });
  view.focus();
}

function togglePair(view: EditorView, left: string, right: string, placeholder: string) {
  const { from, to } = selection(view);
  const text = view.state.sliceDoc(from, to);
  if (text.length >= left.length + right.length && text.startsWith(left) && text.endsWith(right)) {
    const inner = text.slice(left.length, text.length - right.length);
    view.dispatch({
      changes: { from, to, insert: inner },
      selection: { anchor: from, head: from + inner.length },
    });
  } else {
    wrap(view, left, right, placeholder);
  }
  view.focus();
}

function prefixLines(view: EditorView, prefix: string, toggle = false) {
  const { from, to } = selection(view);
  const start = view.state.doc.lineAt(from).number;
  const end = view.state.doc.lineAt(to).number;
  const changes = [];
  let already = true;
  for (let number = start; number <= end; number += 1) {
    const line = view.state.doc.line(number);
    if (!line.text.startsWith(prefix)) already = false;
  }
  for (let number = start; number <= end; number += 1) {
    const line = view.state.doc.line(number);
    if (toggle && already) {
      if (line.text.startsWith(prefix)) changes.push({ from: line.from, to: line.from + prefix.length, insert: "" });
    } else {
      changes.push({ from: line.from, insert: prefix });
    }
  }
  if (changes.length) view.dispatch({ changes });
  view.focus();
}

export function applyCommand(view: EditorView, command: FormatCommand) {
  switch (command) {
    case "bold":
      return togglePair(view, "*", "*", "strong text");
    case "italic":
      return togglePair(view, "_", "_", "emphasized text");
    case "underline":
      return wrap(view, "#underline[", "]", "underlined text");
    case "heading":
      return prefixLines(view, "= ", true);
    case "list":
      return prefixLines(view, "- ", true);
    case "enum":
      return prefixLines(view, "+ ", true);
    case "math":
      return togglePair(view, "$", "$", "x^2");
    case "code":
      return togglePair(view, "`", "`", "code");
    case "reference":
      return wrap(view, "@", "", "label");
    case "comment":
      return prefixLines(view, "// ", true);
  }
}

export function insertFont(view: EditorView, font: string) {
  wrap(view, `#text(font: "${font}")[`, "]", "text");
}

export function insertText(view: EditorView, text: string) {
  const { from, to } = selection(view);
  view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
  view.focus();
}
