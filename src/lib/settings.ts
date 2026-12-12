export type EditorSettings = {
  fontSize: number;
  fontFamily: string;
  lineNumbers: boolean;
  wrap: boolean;
  vim: boolean;
  spellcheck: boolean;
};

export const defaultSettings: EditorSettings = {
  fontSize: 13,
  fontFamily: '"Cascadia Mono", ui-monospace, monospace',
  lineNumbers: true,
  wrap: true,
  vim: false,
  spellcheck: true,
};

export const fontChoices = [
  { label: "Cascadia Mono", value: '"Cascadia Mono", ui-monospace, monospace' },
  { label: "DejaVu Sans Mono", value: '"DejaVu Sans Mono", monospace' },
  { label: "Liberation Mono", value: '"Liberation Mono", monospace' },
  { label: "System monospace", value: "ui-monospace, SFMono-Regular, Menlo, monospace" },
];
