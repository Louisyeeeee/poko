import atlasData from "@/public/assets/bitmap-font/fusion-pixel-20px-demo.json";

export type BitmapGlyph = {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  advance: number;
  family: string;
  cropX?: number;
  cropY?: number;
  cropWidth?: number;
  cropHeight?: number;
  drawOffsetX?: number;
  drawOffsetY?: number;
};

export type BitmapFontAtlas = {
  atlas: string;
  cellWidth: number;
  cellHeight: number;
  fontSize: number;
  columns: number;
  rows: number;
  tracking: number;
  baselineOffset: number;
  chars: string;
  glyphs: Record<string, BitmapGlyph>;
};

export const BITMAP_FONT_ATLAS = atlasData as BitmapFontAtlas;
export const BITMAP_FONT_ATLAS_SRC = "/assets/bitmap-font/fusion-pixel-20px-demo.png";

export function getBitmapGlyph(char: string): BitmapGlyph | null {
  return BITMAP_FONT_ATLAS.glyphs[char] ?? null;
}

export function supportsBitmapText(text: string): boolean {
  for (const char of text) {
    if (char === "\n") continue;
    if (!getBitmapGlyph(char)) return false;
  }
  return true;
}

export function measureBitmapText(text: string): number {
  let cursor = 0;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;

  for (const char of text) {
    const glyph = getBitmapGlyph(char);
    const advance = glyph?.advance ?? BITMAP_FONT_ATLAS.cellWidth;
    const drawOffsetX = glyph?.drawOffsetX ?? 0;
    const cropWidth = glyph?.cropWidth ?? glyph?.width ?? BITMAP_FONT_ATLAS.cellWidth;
    const start = cursor + drawOffsetX;
    const end = start + cropWidth;
    minX = Math.min(minX, start);
    maxX = Math.max(maxX, end);
    cursor += advance;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return 0;
  return Math.max(0, maxX - minX);
}

export function getBitmapTextBounds(text: string): { minX: number; maxX: number; width: number } {
  let cursor = 0;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;

  for (const char of text) {
    const glyph = getBitmapGlyph(char);
    const advance = glyph?.advance ?? BITMAP_FONT_ATLAS.cellWidth;
    const drawOffsetX = glyph?.drawOffsetX ?? 0;
    const cropWidth = glyph?.cropWidth ?? glyph?.width ?? BITMAP_FONT_ATLAS.cellWidth;
    const start = cursor + drawOffsetX;
    const end = start + cropWidth;
    minX = Math.min(minX, start);
    maxX = Math.max(maxX, end);
    cursor += advance;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return { minX: 0, maxX: 0, width: 0 };
  }

  return { minX, maxX, width: Math.max(0, maxX - minX) };
}

function bitmapAdvance(char: string): number {
  return getBitmapGlyph(char)?.advance ?? BITMAP_FONT_ATLAS.cellWidth;
}

function applyBitmapEllipsis(line: string, maxWidth: number): string {
  const ellipsis = "...";
  if (measureBitmapText(line) <= maxWidth) return line;
  let output = line;
  while (output && measureBitmapText(`${output}${ellipsis}`) > maxWidth) {
    output = output.slice(0, -1);
  }
  return output ? `${output}${ellipsis}` : ellipsis;
}

export function wrapBitmapTextLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  options: { ellipsis?: boolean } = {},
): string[] {
  if (maxLines <= 0) return [];
  const lines: string[] = [];
  const paragraphs = text.split("\n");
  let overflowed = false;

  for (let paragraphIndex = 0; paragraphIndex < paragraphs.length; paragraphIndex += 1) {
    const paragraph = paragraphs[paragraphIndex] ?? "";
    let currentLine = "";
    let currentWidth = 0;

    for (let index = 0; index < paragraph.length; index += 1) {
      const char = paragraph[index] ?? "";
      const advance = bitmapAdvance(char);
      if (currentLine && currentWidth + advance > maxWidth) {
        lines.push(currentLine);
        if (lines.length >= maxLines) {
          overflowed = true;
          break;
        }
        currentLine = char;
        currentWidth = advance;
        continue;
      }
      currentLine += char;
      currentWidth += advance;
    }

    if (overflowed) break;
    if (currentLine || paragraph.length === 0) {
      lines.push(currentLine);
      if (lines.length >= maxLines && paragraphIndex < paragraphs.length - 1) {
        overflowed = true;
        break;
      }
    }
  }

  const clamped = lines.slice(0, maxLines);
  if (options.ellipsis && overflowed && clamped.length > 0) {
    clamped[clamped.length - 1] = applyBitmapEllipsis(clamped[clamped.length - 1] ?? "", maxWidth);
  }
  return clamped;
}
