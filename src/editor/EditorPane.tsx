import { useEffect, useRef } from "react";
import { Compartment } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { typst_lezer } from "codemirror-lang-typst/lezer";
import { setDiagnostics } from "@codemirror/lint";
import { vim } from "@replit/codemirror-vim";
import type { Diagnostic } from "../lib/api";

const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--editor-bg)",
    color: "var(--text)",
    fontSize: "var(--editor-font-size, 13px)",
  },
  ".cm-scroller": {
    fontFamily: "var(--editor-font, var(--mono))",
    lineHeight: "1.65",
    overflow: "auto",
  },
  ".cm-content": { padding: "12px 0 80px", caretColor: "var(--text)" },
  ".cm-line": { padding: "0 16px 0 8px" },
  ".cm-gutters": {
    backgroundColor: "var(--editor-bg)",
    color: "var(--muted)",
    border: "none",
    paddingLeft: "6px",
  },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 10px 0 14px", minWidth: "34px" },
  ".cm-activeLine": { backgroundColor: "var(--active-line)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--text)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--selection) !important",
  },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--text)" },
  ".cm-panels": { backgroundColor: "var(--panel-bg)", color: "var(--text)" },
  ".cm-tooltip": {
    backgroundColor: "var(--popover-bg)",
    border: "1px solid var(--border)",
    color: "var(--text)",
    borderRadius: "4px",
    boxShadow: "0 8px 24px #19181f22",
  },
  ".cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--selection)",
    color: "var(--text)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { padding: "3px 8px" },
  ".cm-searchMatch": { backgroundColor: "var(--search-match)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--search-match-selected)" },
});

type Props = {
  initialSource: string;
  diagnostics: Diagnostic[];
  wrap: boolean;
  lineNumbers: boolean;
  vimMode: boolean;
  spellcheck: boolean;
  onChange: (source: string) => void;
  onView?: (view: EditorView | null) => void;
};

export default function EditorPane({
  initialSource,
  diagnostics,
  wrap,
  lineNumbers,
  vimMode,
  spellcheck,
  onChange,
  onView,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const wrapCompartment = useRef(new Compartment());
  const vimCompartment = useRef(new Compartment());
  const spellCompartment = useRef(new Compartment());
  const changeRef = useRef(onChange);
  const onViewRef = useRef(onView);
  changeRef.current = onChange;
  onViewRef.current = onView;

  useEffect(() => {
    if (!host.current) return;
    const instance = new EditorView({
      parent: host.current,
      doc: initialSource,
      extensions: [
        vimCompartment.current.of(vimMode ? vim() : []),
        basicSetup,
        typst_lezer(),
        editorTheme,
        wrapCompartment.current.of(wrap ? EditorView.lineWrapping : []),
        spellCompartment.current.of(
          EditorView.contentAttributes.of({ spellcheck: spellcheck ? "true" : "false" }),
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) changeRef.current(update.state.doc.toString());
        }),
      ],
    });
    view.current = instance;
    onViewRef.current?.(instance);
    return () => {
      instance.destroy();
      view.current = null;
      onViewRef.current?.(null);
    };
    // The editor owns its document after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const instance = view.current;
    if (!instance) return;
    instance.dispatch({
      effects: wrapCompartment.current.reconfigure(wrap ? EditorView.lineWrapping : []),
    });
  }, [wrap]);

  useEffect(() => {
    const instance = view.current;
    if (!instance) return;
    instance.dispatch({
      effects: vimCompartment.current.reconfigure(vimMode ? vim() : []),
    });
  }, [vimMode]);

  useEffect(() => {
    const instance = view.current;
    if (!instance) return;
    instance.dispatch({
      effects: spellCompartment.current.reconfigure(
        EditorView.contentAttributes.of({ spellcheck: spellcheck ? "true" : "false" }),
      ),
    });
  }, [spellcheck]);

  useEffect(() => {
    const instance = view.current;
    if (!instance) return;
    const marks = diagnostics.map((diagnostic) => {
      const lineNumber = Math.min(Math.max(diagnostic.line, 1), instance.state.doc.lines);
      const line = instance.state.doc.line(lineNumber);
      const from = Math.min(line.from + Math.max(diagnostic.column - 1, 0), line.to);
      return {
        from,
        to: Math.min(from + 1, line.to),
        severity: diagnostic.severity,
        message: diagnostic.message,
      };
    });
    setDiagnostics(instance.state, marks);
  }, [diagnostics]);

  return <div className={`editor-host${lineNumbers ? "" : " hide-line-numbers"}`} ref={host} />;
}
