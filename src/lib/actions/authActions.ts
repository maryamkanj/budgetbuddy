'use server'

import { createServerSupabase } from '@/lib/db/server'
import { createClient } from '@supabase/supabase-js'
import { parseOrError, profileUpdateSchema, passwordChangeSchema, deleteAccountSchema, signUpSchema, signInSchema } from '@/lib/validation'
import { getSupabaseAdmin } from '@/lib/db/admin'
import { ActionResult, mapError } from './actionUtils'
import { rateLimit, AUTH_LIMITS } from '@/lib/rateLimit'
import { headers } from 'next/headers'
import { clientIp } from '@/lib/utils/clientIp'

const RATE_LIMIT_ERROR = 'Too many attempts. Please try again later.'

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

    if (!rateLimit(`changePassword:${user.id}`, AUTH_LIMITS.changePassword).ok) {
      return { success: false, error: RATE_LIMIT_ERROR }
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
      password: oldPassword,
    })

    if (verifyError) {
      return { success: false, error: 'Incorrect current password provided' }
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })

    if (updateError) {
      return { success: false, error: mapError(updateError, 'changePassword', 'Could not update password. Please try again.') }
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

    if (userError || !user) return { success: false, error: 'Not authenticated' }

    const { error } = await supabase
      .from('users')
      .update(parsed.data)
      .eq('id', user.id)

    if (error) return { success: false, error: mapError(error, 'updateProfile', 'Could not update profile.') }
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

    if (!rateLimit(`deleteAccount:${user.id}`, AUTH_LIMITS.deleteAccount).ok) {
      return { success: false, error: RATE_LIMIT_ERROR }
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
      password: parsed.data.password,
    })
    if (verifyError) return { success: false, error: 'Incorrect password' }

    // Deleting the auth user cascades to public.users and all user-owned tables.
    const { error: deleteError } = await getSupabaseAdmin().auth.admin.deleteUser(user.id)
    if (deleteError) {
      return { success: false, error: mapError(deleteError, 'deleteAccount', 'Could not delete account. Please try again.') }
    }

    await supabase.auth.signOut()

    return { success: true, data: null }
  } catch (err: unknown) {
    console.error('Account deletion failed:', err)
    return { success: false, error: 'Server error during account deletion' }
  }
}

export async function signInAction(email: unknown, password: unknown): Promise<ActionResult<{ user: { id: string; email: string | undefined } }>> {
  const INVALID = 'Invalid email or password'
  const parsed = signInSchema.safeParse({ email, password })
  if (!parsed.success) return { success: false, error: INVALID }

  try {
    const ip = clientIp(await headers())
    const limited =
      !rateLimit(`signIn:${ip}:${parsed.data.email}`, AUTH_LIMITS.signIn).ok ||
      !rateLimit(`signIn:ip:${ip}`, { limit: 20, windowMs: AUTH_LIMITS.signIn.windowMs }).ok
    if (limited) return { success: false, error: RATE_LIMIT_ERROR }

    const supabase = await createServerSupabase()
    const { data, error } = await supabase.auth.signInWithPassword(parsed.data)

    if (error || !data.user) {
      if (error) console.error('[signIn]', error.message)
      return { success: false, error: INVALID }
    }
    return { success: true, data: { user: { id: data.user.id, email: data.user.email } } }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'signIn', 'Server error during sign in') }
  }
}

export async function signUpAction(email: unknown, password: unknown, name: unknown): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  const parsed = parseOrError(signUpSchema, { email, password, name })
  if (!parsed.success) return parsed

  try {
    const ip = clientIp(await headers())
    if (!rateLimit(`signUp:${ip}`, AUTH_LIMITS.signUp).ok) {
      return { success: false, error: RATE_LIMIT_ERROR }
    }

    const supabase = await createServerSupabase()
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: { data: { name: parsed.data.name } },
    })

    if (error) {
      // Generic message: do not reveal whether the email is already registered.
      return { success: false, error: mapError(error, 'signUp', 'Could not create account. Please check your details and try again.') }
    }

    // No session means Supabase is waiting for the user to confirm their email.
    return { success: true, data: { needsConfirmation: !data.session } }
  } catch (err: unknown) {
    return { success: false, error: mapError(err, 'signUp', 'Server error during sign up') }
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
