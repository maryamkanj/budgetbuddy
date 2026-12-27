import 'server-only';
import { cache } from 'react';
import type { User } from '@supabase/supabase-js';
import { createServerSupabase } from '@/lib/db/server';
import type { Database } from '@/types/database';

type Profile = Database['public']['Tables']['users']['Row'];

/**
 * The signed-in user, verified with Supabase Auth once per request.
 * auth.getUser() is a network round-trip, so the layout, the page and every
 * action share this result instead of each asking again.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createServerSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error ? null : user;
});

/** The signed-in user's profile row (RLS applies), fetched once per request. */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createServerSupabase();
  const { data } = await supabase.from('users').select('*').eq('id', user.id).maybeSingle();
  return data;
});
