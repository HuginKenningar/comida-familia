import { KINDS, MAX_RECORD } from '../../src/lib/types';
import { fail, json, type Env } from './_shared';

const kinds = new Set<string>(KINDS);
interface Incoming { k: string; i: string; d: string | null; u: number }

/**
 * Recibe los cambios de un móvil y devuelve los que le faltan.
 * Gana el cambio más reciente de cada registro. Todo va en una transacción para que ningún
 * móvil vea una revisión antes de que estén guardadas las anteriores.
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await request.json<{ since?: number; changes?: Incoming[] }>().catch(() => null);
  if (!body || !Number.isInteger(body.since) || !Array.isArray(body.changes)) return fail('Petición no válida.', 400);
  const { changes } = body;
  const limit = Date.now() + 5 * 60_000;
  const valid = changes.length <= 500 && changes.every((c) => kinds.has(c.k) && typeof c.i === 'string' && c.i.length > 0 && c.i.length < 200
    && Number.isFinite(c.u) && (c.d === null || (typeof c.d === 'string' && c.d.length < MAX_RECORD)));
  if (!valid) return fail('Cambios no válidos.', 400);

  const statements: D1PreparedStatement[] = [];
  if (changes.length) {
    // Un reloj adelantado no debe ganar para siempre.
    const safe = changes.map((c) => ({ ...c, u: Math.min(c.u, limit) }));
    statements.push(
      env.DB.prepare('UPDATE family SET rev = rev + 1 WHERE id = 1'),
      env.DB.prepare(`
        INSERT INTO records (kind, id, data, updated, rev)
        SELECT value ->> '$.k', value ->> '$.i', value ->> '$.d', value ->> '$.u', (SELECT rev FROM family WHERE id = 1)
        FROM json_each(?1) WHERE true
        ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, updated = excluded.updated, rev = excluded.rev
        WHERE excluded.updated >= records.updated`).bind(JSON.stringify(safe)),
    );
  }
  statements.push(
    env.DB.prepare('SELECT rev FROM family WHERE id = 1'),
    env.DB.prepare('SELECT kind AS k, id AS i, data AS d, updated AS u FROM records WHERE rev > ?').bind(body.since),
  );
  const results = await env.DB.batch<Record<string, unknown>>(statements);
  const [rev, rows] = results.slice(-2);
  return json({ rev: rev.results[0].rev, changes: rows.results });
};
