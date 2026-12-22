// Genera los iconos PNG de la PWA a partir de public/icon.svg (necesita Playwright instalado).
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../public/', import.meta.url);
const svg = await readFile(new URL('icon.svg', root), 'utf8');
const square = svg.replace(' rx="112"', '');
const maskable = square.replace('<g>', '<g transform="translate(51 51) scale(.8)">');
const browser = await chromium.launch();
for (const [name, size, source] of [
  ['icon-192.png', 192, svg], ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, maskable], ['apple-touch-icon.png', 180, square],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  await writeFile(new URL(name, root), await page.screenshot({ omitBackground: true }));
  await page.close();
}
await browser.close();
