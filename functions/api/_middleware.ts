import { codeFrom, fail, isFamily, prepare, type Env } from './_shared';

/** Todo /api exige el código familiar, salvo crear la familia o preguntar si existe. */
export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const open = new URL(request.url).pathname === '/api/family' && (request.method === 'GET' || request.method === 'POST');
  const code = codeFrom(request.headers.get('x-family-code'));
  if (!open && !code) return fail('Código familiar incorrecto.', 401);
  if (!env.DB) return fail('Falta enlazar la base de datos D1 con el nombre DB en Cloudflare.', 503);
  try {
    await prepare(env.DB);
    if (!open && !(await isFamily(code!, env))) return fail('Código familiar incorrecto.', 401);
    return await next();
  } catch (e) {
    console.error(e);
    return fail('Error interno del servidor.', 500);
  }
};
