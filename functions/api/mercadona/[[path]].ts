import { compactCategory, compactTree } from '../../../src/lib/mercadona';
import { fail, json, type Env } from '../_shared';

const API = 'https://tienda.mercadona.es/api';
const WEEK = 7 * 864e5;
const HEADERS = { accept: 'application/json', 'accept-language': 'es', 'user-agent': 'comida-familia/1.0 (uso familiar)' };

/** Lee de Mercadona con caché en D1; si Mercadona falla, sirve la última copia aunque haya caducado. */
async function cached(env: Env, key: string, path: string, compact: (body: unknown) => unknown) {
  const saved = await env.DB.prepare('SELECT body, fetched FROM catalog_cache WHERE key = ?').bind(key).first<{ body: string; fetched: number }>();
  if (saved && Date.now() - saved.fetched < WEEK) return reply(saved.body, saved.fetched);
  try {
    const res = await fetch(`${API}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Mercadona respondió ${res.status}`);
    const body = JSON.stringify(compact(await res.json()));
    const fetched = Date.now();
    await env.DB.prepare('INSERT OR REPLACE INTO catalog_cache (key, body, fetched) VALUES (?, ?, ?)').bind(key, body, fetched).run();
    return reply(body, fetched);
  } catch (e) {
    console.error(key, e);
    if (saved) return reply(saved.body, saved.fetched);
    return fail(`No se ha podido leer el catálogo de Mercadona (${e instanceof Error ? e.message : 'error'}).`, 502);
  }
}

const reply = (body: string, fetched: number) =>
  new Response(`{"fetched":${fetched},"data":${body}}`, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const [resource, id] = (params.path as string[] | undefined) ?? [];
  const warehouse = new URL(request.url).searchParams.get('wh') ?? '';
  if (resource === 'categories' && !id) return cached(env, 'tree', '/categories/?lang=es', compactTree);
  if (resource === 'categories' && /^\d{1,6}$/.test(id) && /^[a-z0-9]{2,16}$/.test(warehouse)) {
    return cached(env, `${warehouse}/${id}`, `/categories/${id}/?lang=es&wh=${warehouse}`, compactCategory);
  }
  if (resource === 'warehouse' && /^\d{5}$/.test(id ?? '')) {
    const res = await fetch(`${API}/postal-codes/actions/change-pc/`, {
      method: 'PUT', headers: { ...HEADERS, 'content-type': 'application/json' },
      body: JSON.stringify({ new_postal_code: id }), signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    const wh = res?.headers.get('x-customer-wh');
    if (res?.ok && wh) return json({ warehouse: wh });
    if (res && res.status >= 400 && res.status < 500 && res.status !== 403 && res.status !== 429) {
      return fail('Mercadona no reparte en ese código postal.', 404);
    }
    return fail('Mercadona no responde ahora mismo.', 502);
  }
  return fail('No encontrado.', 404);
};
