import { fail, isFamily, prepare, type Env } from './_shared';

/** Todo /api exige el código familiar, salvo crear la familia o preguntar si existe. */
export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  if (!env.DB) return fail('Falta enlazar la base de datos D1 con el nombre DB en Cloudflare Pages.', 503);
  try {
    await prepare(env.DB);
    const open = new URL(request.url).pathname === '/api/family' && request.method !== 'PUT';
    if (!open && !(await isFamily(request, env))) return fail('Código familiar incorrecto.', 401);
    return await next();
  } catch (e) {
    console.error(e);
    return fail('Error interno del servidor.', 500);
  }
};
