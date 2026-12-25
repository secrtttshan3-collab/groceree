import { PGlite } from '@electric-sql/pglite';
import migration from '../../supabase/migrations/001_init.sql?raw';
import seed from '../../supabase/seed.sql?raw';

export const db = new PGlite();

// The parts of Supabase the migration relies on, including its habit of granting everything new to both roles.
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid());
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
`);
await db.exec(migration);
await db.exec(seed);

afterAll(() => db.close());

export async function user(): Promise<string> {
  const { rows } = await db.query<{ id: string }>('insert into auth.users default values returning id');
  return rows[0].id;
}

/** Calls a function the way Supabase does: as a visitor (null) or as a signed-in person. */
export async function rpc(uid: string | null, fn: string, ...args: unknown[]): Promise<any> {
  return db.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    const { rows } = await tx.query<{ r: any }>(`select public.${fn}(${args.map((_, i) => `$${i + 1}`)}) as r`, args);
    return rows[0].r;
  });
}

export async function callableBy(role: string): Promise<string[]> {
  const { rows } = await db.query<{ proname: string }>(
    `select proname from pg_proc where pronamespace = 'public'::regnamespace
       and has_function_privilege($1, oid, 'execute') order by proname`, [role]);
  return rows.map(r => r.proname);
}

export async function idOf(table: 'items' | 'kinds', en: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`select id from ${table} where names->>'en' = $1`, [en]);
  return rows[0].id;
}
