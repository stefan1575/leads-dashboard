import type { Db } from './db.ts'

export interface Profile {
  userId: string
  displayName: string
}

export async function saveOwnProfile(
  db: Db,
  displayName: string,
): Promise<Profile> {
  const { data: auth, error: authError } = await db.auth.getUser()
  if (authError) throw authError
  const { data, error } = await db
    .from('profiles')
    .upsert({ user_id: auth.user.id, display_name: displayName })
    .select()
    .single()
  if (error) throw error
  return { userId: data.user_id, displayName: data.display_name }
}

/** Every profile the signed-in user may read. */
export async function readableProfiles(db: Db): Promise<Profile[]> {
  const { data, error } = await db.from('profiles').select()
  if (error) throw error
  return data.map((row) => ({
    userId: row.user_id,
    displayName: row.display_name,
  }))
}
