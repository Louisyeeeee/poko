import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

const DEFAULTS = {
  cellWidth: 20,
  cellHeight: 22,
  fontSize: 20,
  columns: 16,
  tracking: 0,
  baselineOffset: 1,
  outputName: "fusion-pixel-20px-demo",
  charsetFile: path.join(projectRoot, "data", "bitmap-font-charset.txt"),
  outputDir: path.join(projectRoot, "public", "assets", "bitmap-font"),
  latinFont: path.join(projectRoot, "public", "assets", "fonts", "source", "fusion-pixel-10px-proportional-latin.ttf"),
  zhHansFont: path.join(projectRoot, "public", "assets", "fonts", "source", "fusion-pixel-10px-proportional-zh_hans.ttf"),
};

function parseArgs(argv) {
  const options = { ...DEFAULTS };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--cell-width" && next) options.cellWidth = Number(next);
    if (arg === "--cell-height" && next) options.cellHeight = Number(next);
    if (arg === "--font-size" && next) options.fontSize = Number(next);
    if (arg === "--columns" && next) options.columns = Number(next);
    if (arg === "--tracking" && next) options.tracking = Number(next);
    if (arg === "--baseline-offset" && next) options.baselineOffset = Number(next);
    if (arg === "--output-name" && next) options.outputName = next;
    if (arg === "--charset-file" && next) options.charsetFile = path.resolve(projectRoot, next);
    if (arg === "--output-dir" && next) options.outputDir = path.resolve(projectRoot, next);
  }
  return options;
}

function uniqueChars(input) {
  const seen = new Set();
  const chars = [];
  for (const char of input.replace(/\r/g, "").replace(/\n/g, "")) {
    if (!char.trim()) {
      if (!seen.has(" ")) {
        seen.add(" ");
        chars.push(" ");
      }
      continue;
    }
    if (!seen.has(char)) {
      seen.add(char);
      chars.push(char);
    }
  }
  return chars;
}

function familyForChar(char) {
  const codePoint = char.codePointAt(0) ?? 0;
  if (
    (codePoint >= 0x2e80 && codePoint <= 0x9fff) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff)
  ) {
    return "Fusion Pixel Atlas ZH";
  }
  return "Fusion Pixel Atlas Latin";
}

function isCjk(char) {
  const codePoint = char.codePointAt(0) ?? 0;
  return (
    (codePoint >= 0x2e80 && codePoint <= 0x9fff) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff)
  );
}

function scanAlphaBounds(context, width, height) {
  const imageData = context.getImageData(0, 0, width, height);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = imageData.data[(y * width + x) * 4 + 3];
      if (alpha === 0) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  if (maxX < 0 || maxY < 0) {
    return null;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  GlobalFonts.removeAll();
  const latinOk = GlobalFonts.registerFromPath(options.latinFont, "Fusion Pixel Atlas Latin");
  const zhOk = GlobalFonts.registerFromPath(options.zhHansFont, "Fusion Pixel Atlas ZH");
  if (!latinOk || !zhOk) {
    throw new Error("Failed to register Fusion Pixel source fonts.");
  }

  const charsetRaw = await readFile(options.charsetFile, "utf8");
  const chars = uniqueChars(charsetRaw);
  const rows = Math.ceil(chars.length / options.columns);
  const canvas = createCanvas(options.columns * options.cellWidth, rows * options.cellHeight);
  const context = canvas.getContext("2d");
  const glyphCanvas = createCanvas(options.cellWidth, options.cellHeight);
  const glyphContext = glyphCanvas.getContext("2d");

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = false;
  if ("antialias" in context) {
    context.antialias = "none";
  }

  glyphContext.fillStyle = "#ffffff";
  glyphContext.textAlign = "center";
  glyphContext.textBaseline = "middle";
  glyphContext.imageSmoothingEnabled = false;
  if ("antialias" in glyphContext) {
    glyphContext.antialias = "none";
  }

  const pendingGlyphs = [];
  let globalTop = options.cellHeight;

  chars.forEach((char, index) => {
    const column = index % options.columns;
    const row = Math.floor(index / options.columns);
    const x = column * options.cellWidth;
    const y = row * options.cellHeight;
    const family = familyForChar(char);
    glyphContext.clearRect(0, 0, options.cellWidth, options.cellHeight);
    glyphContext.font = `${options.fontSize}px "${family}"`;
    const metrics = glyphContext.measureText(char);
    const centerX = x + options.cellWidth / 2;
    const localCenterX = options.cellWidth / 2;
    // Keep the original 20px baseline while allowing extra vertical padding
    // in taller cells so bottom strokes do not get clipped.
    const centerY = y + options.fontSize / 2 + options.baselineOffset;
    const localCenterY = options.fontSize / 2 + options.baselineOffset;
    glyphContext.fillText(char, localCenterX, localCenterY);
    context.drawImage(glyphCanvas, x, y);

    const advance = Math.max(
      options.cellWidth / (isCjk(char) ? 1 : 2),
      Math.ceil(metrics.width) + options.tracking,
    );

    const bounds = scanAlphaBounds(glyphContext, options.cellWidth, options.cellHeight);
    if (bounds) {
      globalTop = Math.min(globalTop, bounds.minY);
    }

    pendingGlyphs.push({
      char,
      index,
      x,
      y,
      width: options.cellWidth,
      height: options.cellHeight,
      advance,
      family,
      bounds,
      centerX,
      centerY,
    });
  });

  const normalizedTop = globalTop === options.cellHeight ? 0 : globalTop;
  const glyphs = {};

  pendingGlyphs.forEach((glyph) => {
    const bounds = glyph.bounds;
    const cropTop = bounds?.minY ?? 0;
    const cropBottom = bounds ? Math.min(glyph.height - 1, bounds.maxY + 1) : glyph.height - 1;
    const cropLeft = bounds?.minX ?? 0;
    const cropRight = bounds?.maxX ?? glyph.width - 1;

    glyphs[glyph.char] = {
      index: glyph.index,
      x: glyph.x,
      y: glyph.y,
      width: glyph.width,
      height: glyph.height,
      advance: glyph.advance,
      family: glyph.family,
      cropX: glyph.x + cropLeft,
      cropY: glyph.y + cropTop,
      cropWidth: cropRight - cropLeft + 1,
      cropHeight: cropBottom - cropTop + 1,
      drawOffsetX: cropLeft,
      drawOffsetY: Math.max(0, cropTop - normalizedTop),
    };
  });

  await mkdir(options.outputDir, { recursive: true });
  const imagePath = path.join(options.outputDir, `${options.outputName}.png`);
  const jsonPath = path.join(options.outputDir, `${options.outputName}.json`);

  await writeFile(imagePath, await canvas.encode("png"));
  await writeFile(
    jsonPath,
    JSON.stringify(
      {
        atlas: path.relative(projectRoot, imagePath).replaceAll(path.sep, "/"),
        cellWidth: options.cellWidth,
        cellHeight: options.cellHeight,
        fontSize: options.fontSize,
        columns: options.columns,
        rows,
        tracking: options.tracking,
        baselineOffset: options.baselineOffset,
        chars: chars.join(""),
        glyphs,
      },
      null,
      2,
    ),
  );

  console.log(`Generated atlas: ${imagePath}`);
  console.log(`Generated map:   ${jsonPath}`);
  console.log(`Glyphs:          ${chars.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
