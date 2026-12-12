export type Page = { hash: string; svg: string; width: number; height: number };

export type ServerPage = { hash: string; svg?: string; width: number; height: number };

export type DiagnosticSeverity = "error" | "warning" | "info" | "hint";

export type Diagnostic = {
  file: string;
  line: number;
  column: number;
  severity: DiagnosticSeverity;
  message: string;
  source?: "typst" | "tinymist";
};

export type ProjectListing = { root: string; files: string[] };

export type ProjectContents = Record<string, string>;

export type ProjectFile = { path: string; content: string };

export type CompileResult = {
  pages: ServerPage[];
  diagnostics: Diagnostic[];
  elapsedMs: number;
};

export type TinymistInfo = { version: string; typstVersion: string | null };

export type CompilerInfo = { typstVersion: string; tinymist: TinymistInfo | null };

export type LintEvent = { version: number; diagnostics: Diagnostic[] };

async function readError(response: Response) {
  const body = await response.json().catch(() => ({}));
  return body.error || response.statusText;
}

export async function compile(
  entry: string,
  files: ProjectContents,
  signal?: AbortSignal,
  known: string[] = [],
): Promise<CompileResult> {
  const response = await fetch("/api/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entry, files, known }),
    signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function listProjectFiles(): Promise<ProjectListing> {
  const response = await fetch("/api/files");
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function readProjectFile(path: string): Promise<ProjectFile> {
  const response = await fetch(`/api/file?path=${encodeURIComponent(path)}`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function saveProjectFile(path: string, content: string): Promise<{ path: string }> {
  const response = await fetch(`/api/file?path=${encodeURIComponent(path)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function compilerInfo(): Promise<CompilerInfo> {
  const response = await fetch("/api/info");
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function sendLint(sessionId: string, entry: string, files: ProjectContents, version: number) {
  const response = await fetch("/api/lint", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, entry, files, version }),
  });
  if (!response.ok) throw new Error(await readError(response));
}

export function subscribeLint(sessionId: string, onEvent: (event: LintEvent) => void) {
  const source = new EventSource(`/api/lint/stream?session=${encodeURIComponent(sessionId)}`);
  const handler = (event: MessageEvent) => {
    try {
      onEvent(JSON.parse(event.data) as LintEvent);
    } catch {
      // Ignore malformed events; the next one can still be applied.
    }
  };
  source.addEventListener("diagnostics", handler as EventListener);
  return () => {
    source.removeEventListener("diagnostics", handler as EventListener);
    source.close();
  };
}

export async function exportDocument(entry: string, files: ProjectContents, format: "pdf" | "png" | "svg") {
  const response = await fetch(`/api/export?format=${format}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entry, files }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] || `document.${format}`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
