"use client";

import { useEffect, useMemo, useRef } from "react";

import {
  BITMAP_FONT_ATLAS,
  BITMAP_FONT_ATLAS_SRC,
  getBitmapTextBounds,
  getBitmapGlyph,
  supportsBitmapText,
  wrapBitmapTextLines,
} from "@/lib/bitmap-font";

type BitmapTextAlign = "left" | "center" | "right";

type BitmapTextProps = {
  text: string;
  width: number;
  height: number;
  color?: string;
  align?: BitmapTextAlign;
  maxLines?: number;
  lineHeight?: number;
  className?: string;
};

let atlasImagePromise: Promise<HTMLImageElement> | null = null;

function loadAtlasImage() {
  if (!atlasImagePromise) {
    atlasImagePromise = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.src = BITMAP_FONT_ATLAS_SRC;
      image.decoding = "sync";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Unable to load bitmap font atlas."));
    });
  }
  return atlasImagePromise;
}

export function BitmapText({
  text,
  width,
  height,
  color = "#ffffff",
  align = "left",
  maxLines = 1,
  lineHeight = BITMAP_FONT_ATLAS.cellHeight,
  className,
}: BitmapTextProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const supported = useMemo(() => supportsBitmapText(text), [text]);
  const lines = useMemo(() => wrapBitmapTextLines(text, width, maxLines), [maxLines, text, width]);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;

    async function render() {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const image = await loadAtlasImage();
      if (cancelled) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const context = canvas.getContext("2d");
      if (!context) return;

      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.scale(dpr, dpr);
      context.imageSmoothingEnabled = false;

      const totalHeight = lines.length * lineHeight;
      const baseY = Math.max(0, Math.floor((height - totalHeight) / 2));

      lines.forEach((line, lineIndex) => {
        const lineBounds = getBitmapTextBounds(line);
        const startX =
          align === "right"
            ? width - lineBounds.width - lineBounds.minX
            : align === "center"
              ? Math.floor((width - lineBounds.width) / 2) - lineBounds.minX
              : -lineBounds.minX;

        let x = Math.max(0, startX);
        const y = baseY + lineIndex * lineHeight;

        for (const char of line) {
          const glyph = getBitmapGlyph(char);
          if (!glyph) continue;
          const cropX = glyph.cropX ?? glyph.x;
          const cropY = glyph.cropY ?? glyph.y;
          const cropWidth = glyph.cropWidth ?? glyph.width;
          const cropHeight = glyph.cropHeight ?? glyph.height;
          const drawOffsetX = glyph.drawOffsetX ?? 0;
          const drawOffsetY = glyph.drawOffsetY ?? 0;

          context.drawImage(
            image,
            cropX,
            cropY,
            cropWidth,
            cropHeight,
            x + drawOffsetX,
            y + drawOffsetY,
            cropWidth,
            cropHeight,
          );
          x += glyph.advance;
        }
      });

      context.globalCompositeOperation = "source-in";
      context.fillStyle = color;
      context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = "source-over";
    }

    render().catch(() => {
      // Fallback rendering is handled below when glyphs are missing.
    });

    return () => {
      cancelled = true;
    };
  }, [align, color, height, lineHeight, lines, supported, width]);

  if (!supported) {
    return (
      <span
        className={`bitmap-text bitmap-text--fallback${className ? ` ${className}` : ""}`}
        style={{ width, height }}
      >
        {text}
      </span>
    );
  }

  return <canvas ref={canvasRef} className={`bitmap-text${className ? ` ${className}` : ""}`} aria-label={text} />;
}
