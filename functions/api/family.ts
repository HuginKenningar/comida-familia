import { cleanCode, fail, json, sha256, type Env } from './_shared';

/** ¿Hay ya una familia creada en este despliegue? */
export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const row = await env.DB.prepare('SELECT 1 AS ok FROM family WHERE id = 1').first();
  return json({ exists: row !== null });
};

/** Crea la familia. Solo hay una por despliegue, así que nadie más puede usar tu base de datos. */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await request.json<{ code?: string }>().catch(() => ({ code: undefined }));
  const code = cleanCode(body.code ?? null);
  if (code.length < 12) return fail('Código no válido.', 400);
  // Si se borró la familia para cambiar el código, los datos siguen ahí y la numeración continúa.
  const result = await env.DB.prepare('INSERT OR IGNORE INTO family (id, code_hash, rev, created) SELECT 1, ?1, COALESCE(MAX(rev), 0), ?2 FROM records')
    .bind(await sha256(code), new Date().toISOString()).run();
  if (!result.meta.changes) return fail('Esta web ya tiene una familia. Pide el código para unirte.', 409);
  return json({ ok: true }, 201);
};

/** Comprueba el código (lo valida el middleware). */
export const onRequestPut: PagesFunction<Env> = async () => json({ ok: true });
