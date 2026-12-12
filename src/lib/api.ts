export type Page = { hash: string; svg: string; width: number; height: number };

export type ServerPage = { hash: string; svg?: string; width: number; height: number };

export type Diagnostic = {
  file: string;
  line: number;
  column: number;
  severity: "error" | "warning";
  message: string;
};

export type CompileResult = {
  pages: ServerPage[];
  diagnostics: Diagnostic[];
  elapsedMs: number;
};

async function readError(response: Response) {
  const body = await response.json().catch(() => ({}));
  return body.error || response.statusText;
}

export async function compile(source: string, signal?: AbortSignal, known: string[] = []): Promise<CompileResult> {
  const response = await fetch("/api/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source, known }),
    signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function compilerInfo(): Promise<{ typstVersion: string }> {
  const response = await fetch("/api/info");
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function exportDocument(source: string, format: "pdf" | "png" | "svg") {
  const response = await fetch(`/api/export?format=${format}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source }),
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
