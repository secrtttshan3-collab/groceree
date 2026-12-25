// Draws the app icons (a white magnifying glass on market green) into public/. Run: node scripts/icons.mjs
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

// x and y run from 0 to 1; `scale` pulls the drawing inside the maskable safe circle.
const white = (x, y, scale) => {
  const u = (x - 0.5) / scale + 0.5, v = (y - 0.5) / scale + 0.5;
  const r = Math.hypot(u - 0.43, v - 0.43);
  const along = Math.max(0.6, Math.min(0.77, (u + v) / 2)); // nearest point on the handle
  return (r > 0.17 && r < 0.27) || Math.hypot(u - along, v - along) < 0.06;
};

const GREEN = [0x0b, 0x5d, 0x3b];

function png(size, scale) {
  const width = size * 3 + 1; // red, green, blue, after one filter byte per row
  const rows = Buffer.alloc(size * width);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (const dy of [0.25, 0.75]) for (const dx of [0.25, 0.75]) hits += white((x + dx) / size, (y + dy) / size, scale);
      GREEN.forEach((c, i) => { rows[y * width + 1 + x * 3 + i] = c + Math.round((hits / 4) * (255 - c)); });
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
for (const [name, size, scale] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable-512', 512, 0.85], ['apple-touch-icon', 180, 1]]) {
  writeFileSync(new URL(`../public/${name}.png`, import.meta.url), png(size, scale));
}
