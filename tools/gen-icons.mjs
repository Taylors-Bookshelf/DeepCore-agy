#!/usr/bin/env node
// Pure-Node crisp pixel-art PWA & Apple Touch Icon generator (zero external dependencies).
// Reads finalized 32x32 sprites and composites opaque nearest-neighbor icons at 180, 192, and 512 px.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, t, data, crc]);
}

function decodePng(filePath) {
  const buf = fs.readFileSync(filePath);
  let pos = 8; // skip signature
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  let palette = null, trns = null;
  const idat = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[rowOut - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? recon[rowOut - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 0xff;
      recon[rowOut + x] = out;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dst = (y * width + x) * 4;
      const src = (y * width + x) * bpp;
      if (colorType === 6) {
        rgba[dst] = recon[src];
        rgba[dst + 1] = recon[src + 1];
        rgba[dst + 2] = recon[src + 2];
        rgba[dst + 3] = recon[src + 3];
      } else if (colorType === 2) {
        rgba[dst] = recon[src];
        rgba[dst + 1] = recon[src + 1];
        rgba[dst + 2] = recon[src + 2];
        rgba[dst + 3] = 255;
      } else if (colorType === 3 && palette) {
        const idx = bitDepth === 8 ? recon[src] : 0;
        rgba[dst] = palette[idx * 3];
        rgba[dst + 1] = palette[idx * 3 + 1];
        rgba[dst + 2] = palette[idx * 3 + 2];
        rgba[dst + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else {
        rgba[dst] = rgba[dst + 1] = rgba[dst + 2] = recon[src];
        rgba[dst + 3] = colorType === 4 ? recon[src + 1] : 255;
      }
    }
  }
  return { width, height, rgba };
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    Buffer.from(rgba.buffer, y * width * 4, width * 4).copy(raw, row + 1);
  }
  const comp = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', comp), makeChunk('IEND', Buffer.alloc(0))]);
}

function blendPixel(buf, w, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= w || y >= w || a <= 0) return;
  const i = (y * w + x) * 4;
  if (a >= 255) {
    buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
    return;
  }
  const alpha = a / 255;
  const inv = 1 - alpha;
  buf[i] = Math.round(r * alpha + buf[i] * inv);
  buf[i + 1] = Math.round(g * alpha + buf[i + 1] * inv);
  buf[i + 2] = Math.round(b * alpha + buf[i + 2] * inv);
  buf[i + 3] = 255;
}

function fillRect(buf, w, x0, y0, rw, rh, r, g, b, a = 255) {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      blendPixel(buf, w, x, y, r, g, b, a);
    }
  }
}

function drawSpriteScaled(buf, w, sprite, dx, dy, scale, shadow = false) {
  for (let sy = 0; sy < sprite.height; sy++) {
    for (let sx = 0; sx < sprite.width; sx++) {
      const i = (sy * sprite.width + sx) * 4;
      const a = sprite.rgba[i + 3];
      if (!a) continue;
      const r = sprite.rgba[i], g = sprite.rgba[i + 1], b = sprite.rgba[i + 2];
      if (shadow) {
        fillRect(buf, w, dx + sx * scale + Math.max(2, Math.round(scale * 0.5)), dy + sy * scale + Math.max(2, Math.round(scale * 0.65)), scale, scale, 10, 8, 16, Math.round(a * 0.55));
      }
      fillRect(buf, w, dx + sx * scale, dy + sy * scale, scale, scale, r, g, b, a);
    }
  }
}

const blockBasalt = decodePng(path.join(ROOT, 'assets/sprites/blocks/block_basalt.png'));
const toolDiamond = decodePng(path.join(ROOT, 'assets/sprites/tools/tool_diamond.png'));
const orePrism = decodePng(path.join(ROOT, 'assets/sprites/ores/ore_prism.png'));

function generateIcon(size, { maskable = false } = {}) {
  const buf = new Uint8ClampedArray(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;

  // Rich luminous-cavern radial backdrop (opaque, crisp dark indigo-slate with warm prism glow)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - cx, y - cy) / (size * 0.72);
      const glow = Math.max(0, 1 - dist);
      const r = Math.round(28 + glow * 26);
      const g = Math.round(31 + glow * 28);
      const b = Math.round(52 + glow * 44);
      blendPixel(buf, size, x, y, r, g, b, 255);
    }
  }

  // Pixel-aligned frame + Basalt tile + Diamond Hammer & Chisel + Prism spark
  const scale = maskable ? Math.max(3, Math.floor(size / 54)) : Math.max(3, Math.floor(size / 44));
  const tilePx = 32 * scale;
  const framePad = scale * 2;
  const ox = Math.floor((size - tilePx) / 2);
  const oy = Math.floor((size - tilePx) / 2);

  // Drop shadow behind tile frame
  fillRect(buf, size, ox - framePad + scale, oy - framePad + scale * 2, tilePx + framePad * 2, tilePx + framePad * 2, 8, 7, 14, 150);
  // Outer dark pixel outline
  fillRect(buf, size, ox - framePad, oy - framePad, tilePx + framePad * 2, tilePx + framePad * 2, 14, 11, 13, 255);
  // Warm gold-brass inner frame bevel
  fillRect(buf, size, ox - scale, oy - scale, tilePx + scale * 2, tilePx + scale * 2, 201, 138, 36, 255);
  fillRect(buf, size, ox - scale, oy - scale, tilePx + scale * 2, scale, 245, 200, 91, 255);
  fillRect(buf, size, ox - scale, oy + tilePx, tilePx + scale * 2, scale, 125, 80, 16, 255);

  // Basalt stone block background
  drawSpriteScaled(buf, size, blockBasalt, ox, oy, scale, false);
  // Subtle dark tint over rock so foreground tool pops sharply
  fillRect(buf, size, ox, oy, tilePx, tilePx, 18, 20, 38, 56);

  // Diamond Hammer & Chisel centered cleanly on the Basalt tile
  const toolScale = scale;
  const tx = ox;
  const ty = oy;
  drawSpriteScaled(buf, size, toolDiamond, tx, ty, toolScale, true);

  return encodePng(size, size, buf);
}

const outDir = path.join(ROOT, 'icons');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), generateIcon(180));
fs.writeFileSync(path.join(outDir, 'icon-192.png'), generateIcon(192));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), generateIcon(512));
fs.writeFileSync(path.join(outDir, 'icon-512-maskable.png'), generateIcon(512, { maskable: true }));
console.log('Generated crisp icons in icons/: apple-touch-icon.png (180), icon-192.png, icon-512.png, icon-512-maskable.png');
