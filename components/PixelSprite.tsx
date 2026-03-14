"use client";

import { useEffect, useRef } from "react";

type PixelSpriteProps = {
  src: string;
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  frameDurationMs: number;
  ariaLabel?: string;
};

const spriteCache = new Map<string, Promise<HTMLCanvasElement>>();

function loadTransparentSprite(src: string) {
  const existing = spriteCache.get(src);
  if (existing) return existing;

  const promise = new Promise<HTMLCanvasElement>((resolve, reject) => {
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
      for (let index = 0; index < imageData.data.length; index += 4) {
        const r = imageData.data[index];
        const g = imageData.data[index + 1];
        const b = imageData.data[index + 2];
        if (r < 20 && g < 20 && b < 20) {
          imageData.data[index + 3] = 0;
        }
      }
      context.putImageData(imageData, 0, 0);
      resolve(canvas);
    };
    image.onerror = () => reject(new Error(`Unable to load sprite: ${src}`));
  });

  spriteCache.set(src, promise);
  return promise;
}

export function PixelSprite({
  src,
  width,
  height,
  frameWidth,
  frameHeight,
  frameCount,
  frameDurationMs,
  ariaLabel,
}: PixelSpriteProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let animationFrame = 0;

    async function render() {
      const sprite = await loadTransparentSprite(src);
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

      const scale = Math.max(1, Math.floor(Math.min(width / frameWidth, height / frameHeight)));
      const drawWidth = frameWidth * scale;
      const drawHeight = frameHeight * scale;
      const offsetX = Math.floor((width - drawWidth) / 2);
      const offsetY = Math.floor((height - drawHeight) / 2);

      const loop = () => {
        if (cancelled) return;

        const frameIndex = Math.floor(performance.now() / frameDurationMs) % frameCount;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.scale(dpr, dpr);
        context.imageSmoothingEnabled = false;
        context.drawImage(
          sprite,
          frameIndex * frameWidth,
          0,
          frameWidth,
          frameHeight,
          offsetX,
          offsetY,
          drawWidth,
          drawHeight,
        );

        animationFrame = window.requestAnimationFrame(loop);
      };

      loop();
    }

    render().catch(() => {
      // The layout is still valid without the sprite.
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(animationFrame);
    };
  }, [frameCount, frameDurationMs, frameHeight, frameWidth, height, src, width]);

  return <canvas ref={canvasRef} className="pixel-sprite" aria-label={ariaLabel} />;
}
