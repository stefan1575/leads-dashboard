// Writes the database types from supabase/migrations: node scripts/db-types.ts
import { readFileSync, writeFileSync } from "node:fs";
import { destroyStack, freshStack, output } from "./stack.ts";

export const typesFile = "src/integrations/supabase/types.ts";

/** The types the local stack generates from its schema, formatted as the repo formats them. */
export async function generatedTypes(): Promise<string> {
  // Imported here, not at the top, because the check imports this file before it installs prettier.
  const { format, resolveConfig } = await import("prettier");
  const text = output("bun x supabase gen types typescript --local");
  return format(text, { ...(await resolveConfig(typesFile)), filepath: typesFile });
}

export function committedTypes(): string {
  return readFileSync(typesFile, "utf8");
}

if (import.meta.main) {
  try {
    freshStack();
    writeFileSync(typesFile, await generatedTypes());
    console.log(`wrote ${typesFile}`);
  } finally {
    destroyStack();
  }
}
