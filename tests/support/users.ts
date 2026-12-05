// A user of this checkout's local stack, made for one test, acting as that user without signing in.
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Db } from "@/server/db";
import type { Database } from "@/integrations/supabase/types";

/**
 * The secret a local Supabase stack signs its tokens with: Supabase's published demo value, the same in
 * every local stack and never used anywhere else. `signed` checks the stack's own anon key against it.
 */
const localJwtSecret = "super-secret-jwt-token-with-at-least-32-characters-long";

function required(name: string): string {
  const value = process.env[name];
  if (!value)
    throw new Error(
      `${name} is not set: run tests through node scripts/check.ts or node scripts/test-file.ts`,
    );
  return value;
}

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** A token signed as the stack signs its own. It has no expiry, so no test depends on the clock. */
export function signed(claims: Record<string, string>): string {
  const head = base64url({ alg: "HS256", typ: "JWT" });
  const body = `${head}.${base64url(claims)}`;
  return `${body}.${createHmac("sha256", localJwtSecret).update(body).digest("base64url")}`;
}

/** Whether a token the stack issued is signed with the secret these tests sign with. */
export function signsLikeTheStack(token: string): boolean {
  const [head, claims, signature] = token.split(".");
  if (!head || !claims || !signature) return false;
  return (
    createHmac("sha256", localJwtSecret).update(`${head}.${claims}`).digest("base64url") ===
    signature
  );
}

export interface TestUser {
  id: string;
  email: string;
  /** A client acting as this user, so row level security applies as it does live. */
  db: Db;
  token: string;
}

/**
 * A new user, made with one call to the auth server and none after: its token is signed here, so the
 * test never waits on a sign-in. Its email is new, so no other test can reach its rows.
 */
export async function newUser(): Promise<TestUser> {
  const url = required("SUPABASE_URL");
  if (!signsLikeTheStack(required("SUPABASE_ANON_KEY")))
    throw new Error(
      "the local stack no longer signs tokens with Supabase's demo secret: tests can't act as users",
    );
  const admin = createClient<Database>(url, required("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = `${randomUUID()}@test.local`;
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const id = created.data.user.id;
  const token = signed({ sub: id, role: "authenticated", aud: "authenticated", email });
  const db = createClient<Database>(url, required("SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { authorization: `Bearer ${token}` } },
  });
  return { id, email, db, token };
}
