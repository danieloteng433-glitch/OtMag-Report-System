import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.join(process.cwd(), 'public');
const KIT_DIR = path.join(PUBLIC_DIR, 'vercel-kit');
fs.mkdirSync(KIT_DIR, { recursive: true });

// Minimal pure-Node RGBA PNG encoder using zlib.deflateSync
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = clamp(alpha);
  if (a <= 0) return;
  const inv = 1 - a;
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
  buf[idx + 3] = 255;
}

// Signed distance to a rounded box centered at (cx, cy)
function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

// Signed distance to a circle ring centered at (cx, cy)
function sdRing(px, py, cx, cy, radius, thickness) {
  return Math.abs(Math.hypot(px - cx, py - cy) - radius) - thickness;
}

// Crisp segment distance for geometric letters (M)
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Renders the OtMag brand icon: deep forest-emerald full-bleed background (#065f46 -> #044332),
 * golden crest ring (#eab308), and geometric white/gold "OM" monogram centered in the safe zone.
 */
function renderOtMagIcon(size, { maskable = false, rounded = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const scale = maskable ? 0.68 : 0.82; // extra safe zone margin for maskable Android crops
  const badgeHalf = (size / 2) * scale;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const t = clamp((x * 0.4 + y * 0.6) / size);
      // Background gradient: #065f46 -> #033d2d
      let bgR = Math.round(6 + (3 - 6) * t);
      let bgG = Math.round(95 + (61 - 95) * t);
      let bgB = Math.round(70 + (45 - 70) * t);

      if (rounded) {
        const dBg = sdRoundedBox(x + 0.5, y + 0.5, cx, cy, size / 2, size / 2, size * 0.22);
        const bgAlpha = clamp(0.5 - dBg);
        buf[idx] = bgR;
        buf[idx + 1] = bgG;
        buf[idx + 2] = bgB;
        buf[idx + 3] = Math.round(bgAlpha * 255);
      } else {
        buf[idx] = bgR;
        buf[idx + 1] = bgG;
        buf[idx + 2] = bgB;
        buf[idx + 3] = 255;
      }

      if (buf[idx + 3] === 0) continue;

      const px = (x + 0.5 - cx) / badgeHalf; // normalized -1..1 inside safe area
      const py = (y + 0.5 - cy) / badgeHalf;

      // Subtle inner gold ring emblem
      const dRingOuter = sdRing(px, py, 0, 0, 0.86, 0.045);
      if (dRingOuter < 0.04) {
        const a = clamp(0.5 - (dRingOuter * badgeHalf));
        blendPixel(buf, idx, 234, 179, 8, a * 0.92);
      }

      // Stylized "O" on left half (-0.34, 0)
      const dO = sdRing(px, py, -0.31, 0, 0.27, 0.085);
      if (dO < 0.04) {
        const a = clamp(0.5 - (dO * badgeHalf));
        blendPixel(buf, idx, 255, 255, 255, a);
      }

      // Stylized "M" on right half (0.04..0.58, -0.27..0.27)
      const stroke = 0.082;
      const dM1 = sdSegment(px, py, 0.12, 0.27, 0.12, -0.27) - stroke;
      const dM2 = sdSegment(px, py, 0.12, -0.27, 0.34, 0.07) - stroke;
      const dM3 = sdSegment(px, py, 0.34, 0.07, 0.56, -0.27) - stroke;
      const dM4 = sdSegment(px, py, 0.56, -0.27, 0.56, 0.27) - stroke;
      const dM = Math.min(dM1, dM2, dM3, dM4);
      if (dM < 0.04) {
        const a = clamp(0.5 - (dM * badgeHalf));
        blendPixel(buf, idx, 254, 240, 138, a); // warm pale gold-white
      }
    }
  }
  return encodePNG(size, size, buf);
}

const icon192 = renderOtMagIcon(192, { maskable: false, rounded: false });
const icon512 = renderOtMagIcon(512, { maskable: false, rounded: false });
const maskable512 = renderOtMagIcon(512, { maskable: true, rounded: false });
const appleTouch = renderOtMagIcon(180, { maskable: false, rounded: false });

const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#065f46" />
      <stop offset="100%" stop-color="#033d2d" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="96" fill="url(#bg)" />
  <circle cx="256" cy="256" r="180" fill="none" stroke="#eab308" stroke-width="18" opacity="0.92" />
  <circle cx="192" cy="256" r="56" fill="none" stroke="#ffffff" stroke-width="32" />
  <path d="M282 312V200L326 270L370 200V312" fill="none" stroke="#fef08a" stroke-width="30" stroke-linecap="round" stroke-linejoin="round" />
</svg>
`;

const outputs = [
  ['pwa-192x192.png', icon192],
  ['pwa-512x512.png', icon512],
  ['pwa-maskable-512x512.png', maskable512],
  ['apple-touch-icon.png', appleTouch],
  ['icon.svg', Buffer.from(svgIcon, 'utf8')],
];

for (const [name, data] of outputs) {
  fs.writeFileSync(path.join(PUBLIC_DIR, name), data);
  fs.writeFileSync(path.join(KIT_DIR, name), data);
  console.log(`Generated ${name} (${data.length} bytes)`);
}
