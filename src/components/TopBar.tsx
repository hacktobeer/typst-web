import { useEffect, useRef, useState } from "react";
import MenuButton, { type MenuEntry } from "./Menu";
import { PencilIcon } from "./icons";

type Props = {
  title: string;
  onTitle: (title: string) => void;
  renameRequest: number;
  menus: { file: MenuEntry[]; edit: MenuEntry[]; view: MenuEntry[]; help: MenuEntry[] };
};

export default function TopBar({ title, onTitle, renameRequest, menus }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const input = useRef<HTMLInputElement>(null);
  const lastRename = useRef(0);

  useEffect(() => {
    if (renameRequest === lastRename.current) return;
    lastRename.current = renameRequest;
    setDraft(title);
    setEditing(true);
  }, [renameRequest, title]);

  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);

  const commit = () => {
    const next = draft.trim() || "Untitled";
    setEditing(false);
    onTitle(next);
  };

  return (
    <header className="menubar">
      <div className="menubar-left">
        <a className="menu-trigger brand-link" href="https://typst.app" target="_blank" rel="noreferrer">
          Typst
        </a>
        <MenuButton items={menus.file}>File</MenuButton>
        <MenuButton items={menus.edit}>Edit</MenuButton>
        <MenuButton items={menus.view}>View</MenuButton>
        <MenuButton items={menus.help}>Help</MenuButton>
      </div>
      <div className="doc-title">
        {editing ? (
          <input
            ref={input}
            className="title-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") commit();
              if (event.key === "Escape") {
                setDraft(title);
                setEditing(false);
              }
            }}
            aria-label="Document title"
          />
        ) : (
          <button type="button" className="title-button" onClick={() => setEditing(true)} title="Rename file">
            <PencilIcon size={13} />
            <span>{title}</span>
          </button>
        )}
      </div>
    </header>
  );
}
