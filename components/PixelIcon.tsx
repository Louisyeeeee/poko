"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";

type PixelIconProps = {
  src: string;
  width: number;
  height: number;
  ariaLabel?: string;
  className?: string;
  style?: CSSProperties;
};

type TrimmedSprite = {
  canvas: HTMLCanvasElement;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

const iconCache = new Map<string, Promise<TrimmedSprite>>();

function loadTrimmedIcon(src: string) {
  const existing = iconCache.get(src);
  if (existing) return existing;

  const promise = new Promise<TrimmedSprite>((resolve, reject) => {
    const image = new Image();
    image.src = src;
    image.decoding = "sync";
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Canvas context unavailable"));
        return;
      }

      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0);

      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      let minX = canvas.width;
      let minY = canvas.height;
      let maxX = -1;
      let maxY = -1;

      for (let index = 0; index < imageData.data.length; index += 4) {
        const r = imageData.data[index];
        const g = imageData.data[index + 1];
        const b = imageData.data[index + 2];
        if (r < 20 && g < 20 && b < 20) {
          imageData.data[index + 3] = 0;
        }
      }
      context.putImageData(imageData, 0, 0);

      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const alpha = imageData.data[(y * canvas.width + x) * 4 + 3];
          if (alpha === 0) continue;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }

      const bounds =
        maxX >= minX && maxY >= minY
          ? {
              x: minX,
              y: minY,
              width: maxX - minX + 1,
              height: maxY - minY + 1,
            }
          : {
              x: 0,
              y: 0,
              width: canvas.width,
              height: canvas.height,
            };

      resolve({ canvas, bounds });
    };
    image.onerror = () => reject(new Error(`Unable to load icon: ${src}`));
  });

  iconCache.set(src, promise);
  return promise;
}

export function PixelIcon({ src, width, height, ariaLabel, className, style }: PixelIconProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function render() {
      const trimmed = await loadTrimmedIcon(src);
      if (cancelled) return;

      const canvas = canvasRef.current;
      if (!canvas) return;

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

      const scale = Math.max(
        1,
        Math.floor(Math.min(width / trimmed.bounds.width, height / trimmed.bounds.height)),
      );
      const drawWidth = trimmed.bounds.width * scale;
      const drawHeight = trimmed.bounds.height * scale;
      const offsetX = Math.floor((width - drawWidth) / 2);
      const offsetY = Math.floor((height - drawHeight) / 2);

      context.drawImage(
        trimmed.canvas,
        trimmed.bounds.x,
        trimmed.bounds.y,
        trimmed.bounds.width,
        trimmed.bounds.height,
        offsetX,
        offsetY,
        drawWidth,
        drawHeight,
      );
    }

    render().catch(() => {
      // Keep layout stable if icon loading fails.
    });

    return () => {
      cancelled = true;
    };
  }, [height, src, width]);

  return <canvas ref={canvasRef} className={`pixel-icon${className ? ` ${className}` : ""}`} aria-label={ariaLabel} style={style} />;
}
