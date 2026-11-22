'use server'

import { createServerSupabase } from '@/lib/db/server'
import { createClient } from '@supabase/supabase-js'
import { parseOrError, profileUpdateSchema, passwordChangeSchema, deleteAccountSchema } from '@/lib/validation'
import { getSupabaseAdmin } from '@/lib/db/admin'
import { ActionResult } from './actionUtils'
import { AuthTokenResponse, AuthResponse } from '@supabase/supabase-js'

export async function changePasswordAction(rawOld: unknown, rawNew: unknown): Promise<ActionResult<null>> {
  const parsedPw = parseOrError(passwordChangeSchema, { oldPassword: rawOld, newPassword: rawNew })
  if (!parsedPw.success) return parsedPw
  const { oldPassword, newPassword } = parsedPw.data

  try {
    const supabase = await createServerSupabase()

    const { data: userData, error: userError } = await supabase.auth.getUser()
    const user = userData?.user

    if (userError || !user || !user.email) {
      return { success: false, error: 'Unauthorized: No active session found' }
    }

    const verifyClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: 'bb-verify-server-only'
        }
      }
    )

    const { error: verifyError } = await verifyClient.auth.signInWithPassword({
      email: user.email,
      password: oldPassword.trim(),
    })

    if (verifyError) {
      return { success: false, error: 'Incorrect current password provided' }
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })

    if (updateError) {
      return { success: false, error: updateError.message }
    }

    return { success: true, data: null }
  } catch (err: unknown) {
    console.error('Password change critical failure:', err)
    return { success: false, error: 'A server error occurred during password change' }
  }
}

export async function updateProfileAction(updates: unknown): Promise<ActionResult<null>> {
  try {
    const parsed = profileUpdateSchema.safeParse(updates)
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return { success: false, error: 'Invalid profile data' }
    }

    const supabase = await createServerSupabase()
    const { data: userData, error: userError } = await supabase.auth.getUser()
    const user = userData?.user

    if (userError || !user) return { success: false, error: userError?.message || 'Not authenticated' }

    const { error } = await supabase
      .from('users')
      .update(parsed.data)
      .eq('id', user.id)

    if (error) return { success: false, error: error.message }
    return { success: true, data: null }
  } catch (err: unknown) {
    console.error('Profile update failed:', err)
    return { success: false, error: 'Server error during profile update' }
  }
}

export async function deleteAccountAction(rawPassword: unknown): Promise<ActionResult<null>> {
  const parsed = parseOrError(deleteAccountSchema, { password: rawPassword })
  if (!parsed.success) return parsed

  try {
    const supabase = await createServerSupabase()
    const { data: userData, error: userError } = await supabase.auth.getUser()
    const user = userData?.user

    if (userError || !user || !user.email) return { success: false, error: 'Not authenticated' }

    const verifyClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: 'bb-verify-server-only'
        }
      }
    )

    const { error: verifyError } = await verifyClient.auth.signInWithPassword({
      email: user.email,
      password: parsed.data.password,
    })
    if (verifyError) return { success: false, error: 'Incorrect password' }

    // Deleting the auth user cascades to public.users and all user-owned tables.
    const { error: deleteError } = await getSupabaseAdmin().auth.admin.deleteUser(user.id)
    if (deleteError) {
      console.error('Account deletion failed:', deleteError)
      return { success: false, error: 'Could not delete account. Please try again.' }
    }

    await supabase.auth.signOut()

    return { success: true, data: null }
  } catch (err: unknown) {
    console.error('Account deletion failed:', err)
    return { success: false, error: 'Server error during account deletion' }
  }
}

export async function signInAction(email: string, password: string): Promise<ActionResult<AuthTokenResponse['data']>> {
  try {
    const supabase = await createServerSupabase()
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) return { success: false, error: error.message }
    return { success: true, data }
  } catch (err: unknown) {
    console.error('Sign in failed:', err)
    return { success: false, error: 'Server error during sign in' }
  }
}

export async function signUpAction(email: string, password: string, name: string): Promise<ActionResult<AuthResponse['data']>> {
  try {
    const supabase = await createServerSupabase()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name }
      }
    })

    if (error) return { success: false, error: error.message }

    return { success: true, data }
  } catch (err: unknown) {
    console.error('Sign up failed:', err)
    return { success: false, error: 'Server error during sign up' }
  }
}


export async function signOutAction(): Promise<ActionResult<null>> {
  try {
    const supabase = await createServerSupabase()
    await supabase.auth.signOut()
    return { success: true, data: null }
  } catch (err: unknown) {
    console.error('Sign out failed:', err)
    return { success: false, error: 'Server error during sign out' }
  }
}
