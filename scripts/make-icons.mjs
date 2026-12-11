// Draws the extension's own icon (spec §12: no DJP or Coretax logo) and writes
// public/icon/<size>.png, which WXT puts in the manifest. A sheet of paper with
// a folded corner and a down arrow on a green rounded square.
// Run: node scripts/make-icons.mjs (the PNGs are committed; rerun after edits).
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const SIZES = [16, 32, 48, 128];
const GREEN = [11, 110, 79, 255];
const WHITE = [255, 255, 255, 255];
const FOLD = [198, 222, 214, 255];

// Shapes in a 128 × 128 space, painted in order.
const layers = [
  { color: GREEN, inside: (x, y) => inRoundedRect(x, y, 4, 4, 124, 124, 26) },
  { color: WHITE, inside: (x, y) => inPolygon(x, y, [[32, 18], [78, 18], [96, 36], [96, 110], [32, 110]]) },
  { color: FOLD, inside: (x, y) => inPolygon(x, y, [[78, 18], [78, 36], [96, 36]]) },
  { color: GREEN, inside: (x, y) => x >= 57 && x <= 71 && y >= 42 && y <= 72 },
  { color: GREEN, inside: (x, y) => inPolygon(x, y, [[44, 68], [84, 68], [64, 92]]) },
  { color: GREEN, inside: (x, y) => x >= 44 && x <= 84 && y >= 97 && y <= 102 },
];

function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function inPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** RGBA pixels, 8 × 8 samples per pixel for smooth edges. */
function render(size) {
  const samples = 8;
  const pixels = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0, 0];
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = ((px + (sx + 0.5) / samples) * 128) / size;
          const y = ((py + (sy + 0.5) / samples) * 128) / size;
          let color = null;
          for (const layer of layers) if (layer.inside(x, y)) color = layer.color;
          if (!color) continue;
          // Premultiplied sums, so transparent samples do not darken edges.
          for (let c = 0; c < 3; c++) sum[c] += color[c] * color[3];
          sum[3] += color[3];
        }
      }
      const at = (py * size + px) * 4;
      const alpha = sum[3] / (samples * samples);
      for (let c = 0; c < 3; c++) pixels[at + c] = sum[3] ? Math.round(sum[c] / sum[3]) : 0;
      pixels[at + 3] = Math.round(alpha);
    }
  }
  return pixels;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = new URL('../public/icon/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const size of SIZES) writeFileSync(new URL(`${size}.png`, dir), png(size, render(size)));
console.log(`Wrote ${SIZES.map((s) => `public/icon/${s}.png`).join(', ')}`);
