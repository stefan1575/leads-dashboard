// The app's database clients, and the only way server code reads a list.
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** A Supabase client: as one signed-in user, so row level security applies, or with the secret key. */
export type Db = SupabaseClient<Database>;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** A client that passes row level security. Give it only to code that acts on what it was given. */
export function secretDb(): Db {
  return createClient<Database>(required("SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A client acting as the user whose access token this is, so row level security applies. */
export function userDb(accessToken: string): Db {
  return createClient<Database>(required("SUPABASE_URL"), required("SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { authorization: `Bearer ${accessToken}` } },
  });
}

/** One ask of the data API for the rows from `from` to `to`, both counted from 0, in a complete order. */
export type Ask<T> = (
  from: number,
  to: number,
) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** As many rows as one ask may want. The data API sends at most its own `max_rows`, which may be fewer. */
const askFor = 1000;

/**
 * Every row of a list. The data API cuts a long answer off at its `max_rows` without saying so, and that
 * limit lives in the API's config, not here: so this asks again from where the last answer ended, and
 * stops only at an answer with no rows. `ask` orders the rows completely, so no row moves between asks.
 */
export async function everyRow<T>(ask: Ask<T>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await ask(rows.length, rows.length + askFor - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
  }
}

/** One page of a list, and where the next one starts: null when this page holds the list's last row. */
export interface Page<T> {
  rows: T[];
  next: number | null;
}

/**
 * The page of `size` rows starting at `start`. It asks for one row more than the page holds, so it knows
 * whether another page follows without counting the list, and never stops a page short without saying so.
 */
export async function pageOf<T>(ask: Ask<T>, start: number, size: number): Promise<Page<T>> {
  if (!Number.isInteger(start) || start < 0)
    throw new Error(`a page starts at a row, not at ${String(start)}`);
  if (!Number.isInteger(size) || size < 1)
    throw new Error(`a page holds rows, not ${String(size)}`);
  const wanted = await everyRowUpTo(ask, start, size + 1);
  return { rows: wanted.slice(0, size), next: wanted.length > size ? start + size : null };
}

/** Up to `count` rows from `start`, asking again wherever the API stopped short of what was asked. */
async function everyRowUpTo<T>(ask: Ask<T>, start: number, count: number): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < count) {
    const from = start + rows.length;
    const { data, error } = await ask(from, start + count - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
  }
  return rows;
}
