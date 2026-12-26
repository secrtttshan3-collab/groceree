// Draws the app icons (a woven bayong on teal) into public/. Run: node scripts/icons.mjs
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

const TEAL = [0x00, 0x5f, 0x68], PINK = [0xff, 0x9d, 0xbb], WHITE = [0xff, 0xff, 0xff];

// x and y run from 0 to 1; `scale` pulls the drawing inside the maskable safe circle.
const colour = (x, y, scale) => {
  const u = (x - 0.5) / scale + 0.5, v = (y - 0.5) / scale + 0.5;
  if (v < 0.4) { // two handles, the pink one in front
    const on = middle => { const r = Math.hypot((u - middle) / 0.2, (v - 0.4) / 0.25); return r > 0.84 && r < 1; };
    return on(0.46) ? PINK : on(0.54) ? WHITE : TEAL;
  }
  // The body is narrower at the bottom. White straps go across, with a gap above and below; pink ones go down, with a gap on each side.
  const across = ((u - 0.5) / (0.34 - (v - 0.4) * 0.16) + 1) * 2, down = (v - 0.4) / 0.15;
  if (across < 0 || across >= 4 || down < 0 || down >= 3) return TEAL;
  const isAcross = (Math.floor(across) + Math.floor(down)) % 2 === 0, inStrap = (isAcross ? down : across) % 1;
  return inStrap < 0.1 || inStrap > 0.9 ? TEAL : isAcross ? WHITE : PINK;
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
