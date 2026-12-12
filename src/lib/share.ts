// shortcut: base64 links are capped by browser URL length; switch to CompressionStream for large documents.
export function encodeShare(source: string) {
  const bytes = new TextEncoder().encode(source);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeShare(value: string) {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function readShareHash() {
  const match = /(?:^#|&)s=([^&]+)/.exec(window.location.hash);
  if (!match) return null;
  try {
    return decodeShare(match[1]);
  } catch {
    return null;
  }
}

export async function copyShareLink(source: string) {
  const url = `${location.origin}${location.pathname}#s=${encodeShare(source)}`;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    window.prompt("Copy this share link", url);
  }
}
