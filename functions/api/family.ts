import { codeFrom, fail, json, remember, sha256, type Env } from './_shared';

const exists = async (env: Env) => (await env.DB.prepare('SELECT 1 AS ok FROM family WHERE id = 1').first()) !== null;
const TAKEN = 'Esta web ya tiene una familia. Pide el código para unirte.';

/** Código nuevo que llega en el cuerpo. Es muy corto: lo demás ni se lee. */
async function newCode(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 200) return undefined;
  const body = await request.json<{ code?: unknown }>().catch(() => undefined);
  return typeof body?.code === 'string' ? codeFrom(body.code) : undefined;
}

/** ¿Hay ya una familia creada en este despliegue? */
export const onRequestGet: PagesFunction<Env> = async ({ env }) => json({ exists: await exists(env) });

/** Crea la familia. Solo hay una por despliegue, así que nadie más puede usar tu base de datos. */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (await exists(env)) return fail(TAKEN, 409);
  const code = await newCode(request);
  if (!code) return fail('Código no válido.', 400);
  // Si se borró la familia para cambiar el código, los datos siguen ahí y la numeración continúa.
  const result = await env.DB.prepare('INSERT OR IGNORE INTO family (id, code_hash, rev, created) SELECT 1, ?1, COALESCE(MAX(rev), 0), ?2 FROM records')
    .bind(await sha256(code), new Date().toISOString()).run();
  if (!result.meta.changes) return fail(TAKEN, 409);
  return json({ ok: true }, 201);
};

/** Comprueba el código (lo valida el middleware). */
export const onRequestPut: PagesFunction<Env> = async () => json({ ok: true });

/** Cambia el código, por si se ha filtrado o se ha perdido un móvil. El anterior deja de valer; los datos no se tocan. */
export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  const next = await newCode(request);
  if (!next) return fail('Código no válido.', 400);
  const hash = await sha256(next);
  const result = await env.DB.prepare('UPDATE family SET code_hash = ?1 WHERE id = 1 AND code_hash = ?2')
    .bind(hash, await sha256(codeFrom(request.headers.get('x-family-code'))!)).run();
  if (!result.meta.changes) return fail('Código familiar incorrecto.', 401);
  remember(hash);
  return json({ ok: true });
};
