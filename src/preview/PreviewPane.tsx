import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Page } from "../lib/api";

export type Zoom =
  | { mode: "fit-width" | "fit-height" | "fit-page" }
  | { mode: "custom"; value: number };

type Props = {
  pages: Page[];
  compiling: boolean;
  zoom: Zoom;
  onScale: (scale: number) => void;
};


const PAD_Y = 90;
const MIN_SCALE = 0.1;
const MAX_SCALE = 4;

function clamp(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

export default function PreviewPane({ pages, compiling, zoom, onScale }: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const urlCache = useRef(new Map<string, string>());
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const first = pages[0];
  const naturalWidth = (first?.width ?? 595.28) * (96 / 72);
  const naturalHeight = (first?.height ?? 841.89) * (96 / 72);

  const scale = useMemo(() => {
    if (!size.width || !size.height) return zoom.mode === "custom" ? clamp(zoom.value) : 1;
    const padX = size.width < 500 ? 32 : 140;
    const widthScale = (size.width - padX) / naturalWidth;
    const heightScale = (size.height - PAD_Y) / naturalHeight;
    if (zoom.mode === "fit-width") return clamp(widthScale);
    if (zoom.mode === "fit-height") return clamp(heightScale);
    if (zoom.mode === "fit-page") return clamp(Math.min(widthScale, heightScale));
    if (zoom.mode === "custom") return clamp(zoom.value);
    return 1;
  }, [size, zoom, naturalWidth, naturalHeight]);

  useEffect(() => {
    onScale(scale);
  }, [scale, onScale]);

  const urls = useMemo(() => {
    const current = new Map<string, string>();
    for (const page of pages) {
      let url = urlCache.current.get(page.hash);
      if (!url) url = URL.createObjectURL(new Blob([page.svg], { type: "image/svg+xml" }));
      current.set(page.hash, url);
    }
    for (const [hash, url] of urlCache.current) {
      if (!current.has(hash)) URL.revokeObjectURL(url);
    }
    urlCache.current = current;
    return current;
  }, [pages]);

  useEffect(
    () => () => {
      for (const url of urlCache.current.values()) URL.revokeObjectURL(url);
      urlCache.current.clear();
    },
    [],
  );

  return (
    <div className="preview-scroll" ref={scroll}>
      <div className="preview-pages" aria-busy={compiling}>
        {pages.length === 0 ? (
          <div className="preview-empty">{compiling ? "Compiling…" : "No pages"}</div>
        ) : (
          pages.map((page, index) => (
            <div
              className="paper"
              key={index}
              style={{ width: `${page.width * (96 / 72) * scale}px` }}
            >
              <img src={urls.get(page.hash)} alt={`Page ${index + 1}`} draggable={false} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
