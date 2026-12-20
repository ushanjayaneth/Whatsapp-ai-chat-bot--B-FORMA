import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.join(import.meta.dirname, '..', 'public', 'icons');
await fs.mkdir(outDir, { recursive: true });

function svgIcon(size, maskable = false) {
  const pad = maskable ? Math.round(size * 0.14) : 0;
  const rx = maskable ? 0 : Math.round(size * 0.22);
  const inner = size - pad * 2;
  const fontSize = Math.round(inner * 0.56);
  const cy = Math.round(size * 0.5);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${rx}" fill="#14181b"/>
  <rect x="${Math.round(size * 0.12)}" y="${Math.round(size * 0.12)}" width="${Math.round(size * 0.76)}" height="${Math.round(size * 0.76)}" rx="${Math.round(size * 0.16)}" fill="#059669" fill-opacity="0.16" stroke="#10b981" stroke-width="${Math.max(4, Math.round(size * 0.025))}"/>
  <text x="50%" y="${cy + Math.round(fontSize * 0.06)}" dominant-baseline="middle" text-anchor="middle" fill="#10b981" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="${fontSize}">F</text>
</svg>`);
}

await sharp(svgIcon(192)).png().toFile(path.join(outDir, 'icon-192.png'));
await sharp(svgIcon(512)).png().toFile(path.join(outDir, 'icon-512.png'));
await sharp(svgIcon(512, true)).png().toFile(path.join(outDir, 'icon-maskable-512.png'));
await sharp(svgIcon(180)).png().toFile(path.join(outDir, 'apple-touch-icon.png'));
console.log('Generated PWA icons in', outDir);
