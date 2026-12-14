import fs from 'fs';
import path from 'path';
import { env } from '../config/env.js';

const PALETTES = [
  ['#FF2D78', '#111111'],
  ['#FE2C55', '#1F1F23'],
  ['#111111', '#FF2D78'],
  ['#25F4EE', '#111111'],
  ['#7C3AED', '#111111'],
  ['#EA580C', '#18181B'],
  ['#059669', '#111827'],
  ['#DB2777', '#1E1B4B'],
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildProductSvg({ title, category, badge, index }) {
  const [c1, c2] = PALETTES[index % PALETTES.length];
  const shortTitle = escapeXml(title.slice(0, 26));
  const cat = escapeXml(category.toUpperCase());
  const tag = escapeXml(badge || 'SHOPON');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="900" viewBox="0 0 720 900">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="48%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="720" height="900" fill="url(#g)"/>
  <circle cx="360" cy="390" r="280" fill="url(#glow)"/>
  <circle cx="360" cy="390" r="185" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="3"/>
  <rect x="44" y="44" rx="22" ry="22" width="180" height="44" fill="#000000" fill-opacity="0.55"/>
  <text x="134" y="73" font-family="Arial, sans-serif" font-size="20" font-weight="800" fill="#ffffff" text-anchor="middle">${cat}</text>
  <rect x="500" y="44" rx="22" ry="22" width="176" height="44" fill="#FE2C55"/>
  <text x="588" y="73" font-family="Arial, sans-serif" font-size="18" font-weight="800" fill="#ffffff" text-anchor="middle">${tag}</text>
  <text x="360" y="405" font-family="Arial, sans-serif" font-size="92" font-weight="900" fill="#ffffff" fill-opacity="0.92" text-anchor="middle">SHOPON</text>
  <text x="360" y="458" font-family="Arial, sans-serif" font-size="22" font-weight="700" letter-spacing="6" fill="#ffffff" fill-opacity="0.72" text-anchor="middle">LIVE DROP</text>
  <rect x="44" y="736" rx="20" ry="20" width="632" height="116" fill="#000000" fill-opacity="0.52"/>
  <text x="360" y="804" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#ffffff" text-anchor="middle">${shortTitle}</text>
</svg>`;
}

/**
 * Creates a minimal valid MP4 byte stream (ftyp + free + mdat) so HTTP 206
 * byte-range streaming endpoints can serve real downloadable byte ranges.
 */
function buildMinimalMp4Buffer(labelBytes = 'SHOPON') {
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
    0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32,
  ]);
  const payload = Buffer.alloc(4096, 0x20);
  Buffer.from(`SHOPON-MP4-DEMO:${labelBytes}`).copy(payload, 0);
  const mdatHeader = Buffer.alloc(8);
  mdatHeader.writeUInt32BE(8 + payload.length, 0);
  mdatHeader.write('mdat', 4, 'ascii');
  return Buffer.concat([ftyp, mdatHeader, payload]);
}

export function ensureSampleMediaAssets(products, shows) {
  const samplesDir = path.join(env.uploadsDir, 'samples');
  fs.mkdirSync(samplesDir, { recursive: true });
  fs.mkdirSync(path.join(env.uploadsDir, 'images'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadsDir, 'videos'), { recursive: true });

  products.forEach((p, idx) => {
    const imgFile = `product-${idx + 1}.svg`;
    const imgPath = path.join(samplesDir, imgFile);
    if (!fs.existsSync(imgPath)) {
      fs.writeFileSync(
        imgPath,
        buildProductSvg({
          title: p.title,
          category: p.category,
          badge: p.is_auction_eligible ? 'AUCTION' : 'BUY NOW',
          index: idx,
        }),
        'utf8'
      );
    }
    const vidFile = `demo-product-${idx + 1}.mp4`;
    const vidPath = path.join(samplesDir, vidFile);
    if (!fs.existsSync(vidPath)) {
      fs.writeFileSync(vidPath, buildMinimalMp4Buffer(p.title));
    }
  });

  shows.forEach((s, idx) => {
    const showImg = `show-${idx + 1}.svg`;
    const showPath = path.join(samplesDir, showImg);
    if (!fs.existsSync(showPath)) {
      fs.writeFileSync(
        showPath,
        buildProductSvg({
          title: s.title,
          category: s.category,
          badge: s.status === 'live' ? 'LIVE NOW' : 'UPCOMING',
          index: idx + 2,
        }),
        'utf8'
      );
    }
  });
}
