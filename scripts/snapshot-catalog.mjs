// Descarga el catálogo de alimentación de Mercadona y lo guarda en public/catalog.json.
// Uso: npm run catalogo -- 28001     (el código postal es opcional; por defecto 28001)
import { writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const API = 'https://tienda.mercadona.es/api';
const postalCode = process.argv[2] ?? '28001';
if (!/^\d{5}$/.test(postalCode)) throw new Error('El código postal debe tener 5 cifras');

// Secciones que no son comida ni bebida.
const SKIP = new Set([20, 21, 22, 23, 24, 25, 26]);

// curl respeta el proxy y los certificados del sistema sin configurar nada más.
const curl = async (args) =>
  (await run('curl', ['-sS', '--fail', '-m', '30', '--retry', '3', ...args], { maxBuffer: 5e7 })).stdout;
const get = async (path) => JSON.parse(await curl([`${API}${path}`]));

const headers = await curl(['-X', 'PUT', '-H', 'content-type: application/json', '--data',
  JSON.stringify({ new_postal_code: postalCode }), '-D', '-', '-o', '/dev/null',
  `${API}/postal-codes/actions/change-pc/`]);
const wh = /x-customer-wh:\s*(\S+)/i.exec(headers)?.[1];
if (!wh) throw new Error('Mercadona no ha devuelto almacén para ese código postal');

const tree = await get('/categories/?lang=es');
const jobs = tree.results
  .filter((s) => !SKIP.has(s.id))
  .flatMap((s) => s.categories.map((c) => ({ id: c.id, name: c.name, section: s.id, sectionName: s.name })));

const products = new Map();
const failed = [];
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < jobs.length) {
    const job = jobs[next++];
    try {
      const detail = await get(`/categories/${job.id}/?lang=es&wh=${wh}`);
      for (const group of detail.categories ?? []) {
        for (const p of group.products ?? []) {
          if (products.has(p.id)) continue;
          products.set(p.id, compact(p, job, group.name));
        }
      }
    } catch (e) {
      failed.push(`${job.id} ${job.name}: ${String(e.message).split('\n')[0]}`);
    }
  }
}));

if (failed.length) {
  console.error('Categorías con error:\n' + failed.join('\n'));
  process.exit(1);
}

// Mismo formato que produce src/lib/mercadona.ts (compactProduct).
function compact(p, job, group) {
  const q = p.price_instructions;
  return {
    id: String(p.id),
    n: p.display_name,
    p: p.packaging ?? '',
    t: (p.thumbnail ?? '').replace('https://prod-mercadona.imgix.net/images/', '').split('?')[0],
    e: Number(q.unit_price),
    s: q.unit_size,
    f: q.size_format,
    ...(q.approx_size ? { a: 1 } : {}),
    ...(q.drained_weight ? { d: q.drained_weight } : {}),
    ...(q.total_units ? { u: q.total_units } : {}),
    c: job.id,
    g: group,
  };
}

const out = {
  date: new Date().toISOString(),
  wh,
  categories: jobs,
  products: [...products.values()],
};
await writeFile(new URL('../public/catalog.json', import.meta.url), JSON.stringify(out));
console.log(`Almacén ${wh}: ${out.products.length} productos en ${jobs.length} categorías`);
