import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const CODE = 'ABCD-EFGH-JKMN';
const OTHER = 'PQRS-TUVW-XYZ2';

/** D1 en memoria que cuenta las consultas. */
function database() {
  const db = new DatabaseSync(':memory:');
  const fake = { queries: 0, prepare: (sql: string) => statement(sql, []), batch: async (list: { run: () => unknown }[]) => Promise.all(list.map((s) => s.run())) };
  const statement = (sql: string, args: (string | number)[]) => ({
    bind: (...next: (string | number)[]) => statement(sql, next),
    first: async () => { fake.queries++; return db.prepare(sql).get(...args) ?? null; },
    run: async () => { fake.queries++; return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
  });
  return fake;
}

/** Un servidor recién arrancado: los módulos guardan estado, así que se cargan de nuevo. */
async function server(db: ReturnType<typeof database>) {
  vi.resetModules();
  const { onRequest } = await import('../functions/api/_middleware');
  const family = await import('../functions/api/family');
  const routes = { GET: family.onRequestGet, POST: family.onRequestPost, PUT: family.onRequestPut, PATCH: family.onRequestPatch };
  return async (method: string, path: string, { code, body }: { code?: string; body?: string } = {}) => {
    const request = new Request(`https://casa.test/api/${path}`, {
      method, body, headers: { ...(code !== undefined && { 'x-family-code': code }), ...(body && { 'content-length': String(body.length) }) },
    });
    const context = { request, env: { DB: db }, next: async () => new Response('datos') } as never;
    const handler = path === 'family' && method in routes ? routes[method as keyof typeof routes] : undefined;
    const next = async () => (handler ? handler(context) : new Response('datos'));
    return (await onRequest({ ...(context as object), next } as never)).status;
  };
}

describe('protección frente a desconocidos', () => {
  let db: ReturnType<typeof database>;
  let call: Awaited<ReturnType<typeof server>>;
  beforeEach(async () => {
    vi.useRealTimers();
    db = database();
    call = await server(db);
    expect(await call('POST', 'family', { body: JSON.stringify({ code: CODE }) })).toBe(201);
    db.queries = 0;
  });

  it('sin un código con la forma correcta no toca la base de datos', async () => {
    for (const code of [undefined, '', 'hola', 'A'.repeat(5000), "' OR 1=1 --"]) {
      for (const [method, path] of [['POST', 'sync'], ['GET', 'mercadona/categories'], ['PUT', 'family'], ['PATCH', 'family'], ['DELETE', 'family'], ['HEAD', 'family']]) {
        expect(await call(method, path, { code })).toBe(401);
      }
    }
    expect(db.queries).toBe(0);
  });

  it('un código inventado no entra, tampoco después de entrar la familia', async () => {
    expect(await call('POST', 'sync', { code: OTHER })).toBe(401);
    expect(await call('POST', 'sync', { code: CODE })).toBe(200);
    expect(await call('POST', 'sync', { code: OTHER })).toBe(401);
    expect(await call('PATCH', 'family', { code: OTHER, body: JSON.stringify({ code: OTHER }) })).toBe(401);
    expect(await call('POST', 'sync', { code: OTHER })).toBe(401);
  });

  it('nadie crea otra familia encima', async () => {
    for (const body of [JSON.stringify({ code: OTHER }), 'x'.repeat(100_000), '{}']) expect(await call('POST', 'family', { body })).toBe(409);
    expect(await call('POST', 'sync', { code: CODE })).toBe(200);
  });

  it('recuerda el código válido para no consultarlo cada vez', async () => {
    expect(await call('POST', 'sync', { code: CODE })).toBe(200);
    const first = db.queries;
    for (let i = 0; i < 20; i++) expect(await call('POST', 'sync', { code: 'abcdefghjkmn' })).toBe(200);
    expect(db.queries).toBe(first);
  });

  it('al cambiar el código, el anterior deja de valer en todos los servidores en menos de un minuto', async () => {
    const far = await server(db);
    expect(await far('POST', 'sync', { code: CODE })).toBe(200);
    expect(await call('PATCH', 'family', { code: CODE, body: JSON.stringify({ code: OTHER }) })).toBe(200);
    expect(await call('POST', 'sync', { code: CODE })).toBe(401);
    expect(await call('POST', 'sync', { code: OTHER })).toBe(200);
    expect(await far('POST', 'sync', { code: OTHER })).toBe(200);
    vi.useFakeTimers({ now: Date.now() + 31_000, toFake: ['Date'] });
    expect(await far('POST', 'sync', { code: CODE })).toBe(401);
  });

  it('no acepta un código nuevo mal formado', async () => {
    for (const body of ['', '{}', 'null', '{"code":5}', '{"code":"corto"}', JSON.stringify({ code: OTHER, x: 'x'.repeat(300) })]) {
      expect(await call('PATCH', 'family', { code: CODE, body })).toBe(400);
    }
    expect(await call('PUT', 'family', { code: CODE })).toBe(200);
  });
});
