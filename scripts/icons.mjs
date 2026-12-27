// Draws the app icons (a stall's price card with a ₱ on it) into public/. Run: node scripts/icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

const AUBERGINE = [0x4a, 0x19, 0x42], MANGO = [0xff, 0xcd, 0x38];

// x and y run from 0 to 1; `scale` pulls the drawing inside the maskable safe circle.
const colour = (x, y, scale) => {
  const u = (x - 0.5) / scale + 0.5, v = (y - 0.5) / scale + 0.5;
  const inBox = (left, top, right, bottom, r) => {
    const dx = Math.max(left + r - u, u - right + r, 0), dy = Math.max(top + r - v, v - bottom + r, 0);
    return u >= left && u <= right && v >= top && v <= bottom && Math.hypot(dx, dy) <= r;
  };
  if (!inBox(0.2, 0.14, 0.8, 0.86, 0.07)) return AUBERGINE;
  const bowl = Math.hypot(Math.max(u - 0.5, 0), v - 0.425);
  const inBowl = u >= 0.38 && bowl <= 0.155 && (bowl >= 0.075 || u < 0.46);
  const isPeso = (inBowl && u <= 0.5 ? v >= 0.27 && v <= 0.58 && (u < 0.46 || Math.abs(v - 0.425) >= 0.075) : inBowl)
    || inBox(0.38, 0.27, 0.46, 0.74, 0) || inBox(0.3, 0.365, 0.7, 0.405, 0) || inBox(0.3, 0.445, 0.7, 0.485, 0);
  return isPeso ? AUBERGINE : MANGO;
};

function png(size, scale) {
  const width = size * 3 + 1; // red, green, blue, after one filter byte per row
  const rows = Buffer.alloc(size * width);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const parts = [0.125, 0.375, 0.625, 0.875].flatMap(dy => [0.125, 0.375, 0.625, 0.875].map(dx => colour((x + dx) / size, (y + dy) / size, scale)));
      for (let i = 0; i < 3; i++) rows[y * width + 1 + x * 3 + i] = Math.round(parts.reduce((sum, c) => sum + c[i], 0) / parts.length);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8; // bit depth
  head[9] = 2; // colour type: red, green, blue
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
for (const [name, size, scale] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable-512', 512, 0.8], ['apple-touch-icon', 180, 1]]) {
  writeFileSync(new URL(`../public/${name}.png`, import.meta.url), png(size, scale));
}
