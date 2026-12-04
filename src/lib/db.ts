import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../database.types.ts'

/** A Supabase client acting as one signed-in user, so row level security applies. */
export type Db = SupabaseClient<Database>
