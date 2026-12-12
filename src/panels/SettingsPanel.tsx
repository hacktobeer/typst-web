import { useEffect, useState } from "react";
import type { TinymistInfo } from "../lib/api";
import { fontChoices, type EditorSettings } from "../lib/settings";

type Props = {
  settings: EditorSettings;
  version: string;
  tinymist: TinymistInfo | null;
  onChange: (patch: Partial<EditorSettings>) => void;
};

export default function SettingsPanel({ settings, version, tinymist, onChange }: Props) {
  const [fontSize, setFontSize] = useState(String(settings.fontSize));

  useEffect(() => {
    setFontSize(String(settings.fontSize));
  }, [settings.fontSize]);

  const handleFontSize = (value: string) => {
    setFontSize(value);
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed >= 10 && parsed <= 24) {
      onChange({ fontSize: parsed });
    }
  };

  const commitFontSize = () => {
    const parsed = Number(fontSize);
    const next = Number.isFinite(parsed) ? Math.min(24, Math.max(10, Math.round(parsed))) : 13;
    setFontSize(String(next));
    if (next !== settings.fontSize) onChange({ fontSize: next });
  };

  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h3>Playground settings</h3>
        <label className="setting-row">
          <span>Compiler</span>
          <span className="setting-value">Latest (Typst {version})</span>
        </label>
        <label className="setting-row">
          <span>Linter</span>
          <span className="setting-value">{tinymist ? `Tinymist ${tinymist.version}` : "Not installed"}</span>
        </label>
      </section>

      <section className="settings-section">
        <h3>Editor settings</h3>
        <label className="setting-row">
          <span>Font size in the editor</span>
          <input
            className="setting-input number"
            type="number"
            min={10}
            max={24}
            value={fontSize}
            onChange={(event) => handleFontSize(event.target.value)}
            onBlur={commitFontSize}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        </label>
        <label className="setting-row">
          <span>Line numbers</span>
          <select
            className="setting-input"
            value={settings.lineNumbers ? "normal" : "hidden"}
            onChange={(event) => onChange({ lineNumbers: event.target.value === "normal" })}
          >
            <option value="normal">Normal</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        <label className="setting-row">
          <span>Font family in the editor</span>
          <select
            className="setting-input"
            value={settings.fontFamily}
            onChange={(event) => onChange({ fontFamily: event.target.value })}
          >
            {fontChoices.map((font) => (
              <option key={font.value} value={font.value}>{font.label}</option>
            ))}
          </select>
        </label>
        <label className="setting-row checkbox">
          <span>Wrap lines</span>
          <input type="checkbox" checked={settings.wrap} onChange={(event) => onChange({ wrap: event.target.checked })} />
        </label>
        <label className="setting-row checkbox">
          <span>
            Enable Vim Mode
            <small>Applies keybindings as known from Vim.</small>
          </span>
          <input type="checkbox" checked={settings.vim} onChange={(event) => onChange({ vim: event.target.checked })} />
        </label>
        <label className="setting-row checkbox">
          <span>Spellcheck</span>
          <input type="checkbox" checked={settings.spellcheck} onChange={(event) => onChange({ spellcheck: event.target.checked })} />
        </label>
      </section>
    </div>
  );
}
