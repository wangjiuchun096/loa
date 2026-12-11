#!/usr/bin/env node
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ICONS_DIR = path.join(ROOT, "apps", "desktop", "src-tauri", "icons");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderLoaIconRgba(size) {
  const data = Buffer.alloc(size * size * 4);
  const pad = size * 0.08;
  const radius = size * 0.22;

  function insideRoundedRect(x, y, x0, y0, x1, y1, r) {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x;
    const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y;
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      if (!insideRoundedRect(x, y, pad, pad, size - pad, size - pad, radius)) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      // Smooth deep-cobalt to vibrant-blue vertical gradient
      const t = y / size;
      let r = Math.round(24 + t * 24);
      let g = Math.round(82 + t * 44);
      let b = Math.round(220 + t * 30);

      // Draw crisp minimalist geometric "L" emblem + orbit dot in white
      const nx = x / size;
      const ny = y / size;
      const inVertStem = nx >= 0.31 && nx <= 0.44 && ny >= 0.24 && ny <= 0.75;
      const inHorizBase = nx >= 0.31 && nx <= 0.70 && ny >= 0.63 && ny <= 0.75;
      const dxDot = nx - 0.65;
      const dyDot = ny - 0.33;
      const inOrbitDot = dxDot * dxDot + dyDot * dyDot <= 0.075 * 0.075;

      if (inVertStem || inHorizBase) {
        r = 255;
        g = 255;
        b = 255;
      } else if (inOrbitDot) {
        r = 125;
        g = 228;
        b = 255;
      }

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return data;
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rawRows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    rawRows[rowStart] = 0; // filter: None
    rgba.copy(rawRows, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const compressed = zlib.deflateSync(rawRows, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function writePng(filePath, size) {
  const rgba = renderLoaIconRgba(size);
  await fsp.writeFile(filePath, encodePng(size, rgba));
}

await fsp.mkdir(ICONS_DIR, { recursive: true });
await writePng(path.join(ICONS_DIR, "32x32.png"), 32);
await writePng(path.join(ICONS_DIR, "128x128.png"), 128);
await writePng(path.join(ICONS_DIR, "128x128@2x.png"), 256);
await writePng(path.join(ICONS_DIR, "icon.png"), 512);

// Build native macOS .icns using iconutil
if (process.platform === "darwin") {
  const iconsetDir = path.join(ICONS_DIR, "loa.iconset");
  await fsp.rm(iconsetDir, { recursive: true, force: true });
  await fsp.mkdir(iconsetDir, { recursive: true });

  const entries = [
    ["icon_16x16.png", 16],
    ["icon_16x16@2x.png", 32],
    ["icon_32x32.png", 32],
    ["icon_32x32@2x.png", 64],
    ["icon_128x128.png", 128],
    ["icon_128x128@2x.png", 256],
    ["icon_256x256.png", 256],
    ["icon_256x256@2x.png", 512],
    ["icon_512x512.png", 512],
  ];
  for (const [name, sz] of entries) {
    await writePng(path.join(iconsetDir, name), sz);
  }
  execFileSync("iconutil", ["-c", "icns", iconsetDir, "-o", path.join(ICONS_DIR, "icon.icns")], {
    stdio: "inherit",
  });
  await fsp.rm(iconsetDir, { recursive: true, force: true });
}

const files = fs.readdirSync(ICONS_DIR).sort();
console.log(`Generated macOS icons in ${path.relative(ROOT, ICONS_DIR)}: ${files.join(", ")}`);
