'use server'

import { createServerSupabase } from '@/lib/db/server';
import { Database } from '@/types/database'
import { revalidatePath, unstable_noStore as noStore } from 'next/cache'
import { getAuthenticatedUser, enforcePlanLimit, ActionResult, mapError } from '@/lib/actions/actionUtils'
import {
  parseOrError, uuidSchema, salaryCreateSchema, salaryUpdateSchema,
  allocationCreateSchema, allocationUpdateSchema
} from '@/lib/validation'
import { allocationAmount, fitsWithinSalary, remainingPercentage } from '@/lib/utils/allocations'

type ServerClient = Awaited<ReturnType<typeof createServerSupabase>>
type AllocationRow = Database['public']['Tables']['salary_allocations']['Row']

/** Re-derive allocated_amount for every allocation of a salary (after base_salary/currency changes). */
async function recomputeAllocationAmounts(client: ServerClient, salary: { id: string; base_salary: number; currency: string }) {
  const { data: allocations, error } = await client
    .from('salary_allocations')
    .select('id, percentage, allocated_amount')
    .eq('salary_id', salary.id)
  if (error) throw error
  for (const a of (allocations ?? []) as Pick<AllocationRow, 'id' | 'percentage' | 'allocated_amount'>[]) {
    const amount = allocationAmount(salary.base_salary, a.percentage, salary.currency)
    if (amount === Number(a.allocated_amount)) continue
    const { error: updateError } = await client.from('salary_allocations').update({ allocated_amount: amount }).eq('id', a.id)
    if (updateError) throw updateError
  }
}

const overAllocatedError = (allocations: Pick<AllocationRow, 'id' | 'percentage'>[], excludeId?: string) =>
  ({ success: false as const, error: `Total allocation cannot exceed 100% (${remainingPercentage(allocations, excludeId)}% left)` })

export async function createSalaryAction(input: unknown): Promise<ActionResult<Database['public']['Tables']['salaries']['Row']>> {
  const parsed = parseOrError(salaryCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user, tier } = await getAuthenticatedUser(supabase)

  if (!user || !tier) return { success: false, error: 'Not authenticated' }

  const limitError = await enforcePlanLimit(supabase, user.id, tier, 'salaries')
  if (limitError) return limitError

  const client = supabase
  const { data: created, error } = await (client
    .from('salaries')
    .insert({ ...parsed.data, user_id: user.id })
    .select()
    .single() as unknown as Promise<{ data: Database['public']['Tables']['salaries']['Row'] | null; error: { message: string } | null }>)

  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!created) return { success: false, error: 'Failed to create salary' }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: created }
}

export async function updateSalaryAction(id: unknown, input: unknown): Promise<ActionResult<Database['public']['Tables']['salaries']['Row']>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(salaryUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase
  const { data: updated, error } = await (client
    .from('salaries')
    .update(parsed.data)
    .eq('id', parsedId.data)
    .eq('user_id', user.id)
    .select()
    .single() as unknown as Promise<{ data: Database['public']['Tables']['salaries']['Row'] | null; error: { message: string } | null }>)

  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!updated) return { success: false, error: 'Failed to update salary' }
  if (parsed.data.base_salary !== undefined || parsed.data.currency !== undefined) {
    try {
      await recomputeAllocationAmounts(client, updated)
    } catch (err) {
      return { success: false, error: mapError(err, 'salaries', 'Salary updated, but allocations could not be recalculated') }
    }
  }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: updated }
}

export async function deleteSalaryAction(id: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase

  const { error } = await (client
    .from('salaries')
    .delete()
    .eq('id', parsedId.data)
    .eq('user_id', user.id) as unknown as Promise<{ error: { message: string } | null }>)

  if (error) return { success: false, error: mapError(error, 'salaries') }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: null }
}


export async function createSalaryAllocationAction(input: unknown): Promise<ActionResult<Database['public']['Tables']['salary_allocations']['Row']>> {
  const parsed = parseOrError(allocationCreateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase
  const { data: salary } = await client
    .from('salaries')
    .select('id, base_salary, currency')
    .eq('id', parsed.data.salary_id)
    .eq('user_id', user.id)
    .single()

  if (!salary) return { success: false, error: 'Salary not found or access denied' }

  const { data: siblings, error: siblingsError } = await client
    .from('salary_allocations')
    .select('id, percentage')
    .eq('salary_id', salary.id)
  if (siblingsError) return { success: false, error: mapError(siblingsError, 'salaries') }
  const existing = (siblings ?? []) as Pick<AllocationRow, 'id' | 'percentage'>[]
  if (!fitsWithinSalary(existing, parsed.data.percentage)) return overAllocatedError(existing)

  const { data: created, error } = await (client
    .from('salary_allocations')
    .insert({
      salary_id: salary.id,
      category: parsed.data.category,
      percentage: parsed.data.percentage,
      allocated_amount: allocationAmount(salary.base_salary, parsed.data.percentage, salary.currency),
    })
    .select()
    .single() as unknown as Promise<{ data: Database['public']['Tables']['salary_allocations']['Row'] | null; error: { message: string } | null }>)

  if (error) return { success: false, error: mapError(error, 'salaries') }
  if (!created) return { success: false, error: 'Failed to create allocation' }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: created }
}

export async function updateSalaryAllocationAction(id: unknown, input: unknown): Promise<ActionResult<Database['public']['Tables']['salary_allocations']['Row']>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const parsed = parseOrError(allocationUpdateSchema, input)
  if (!parsed.success) return parsed
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase

  const { data: existing } = await (client
    .from('salary_allocations')
    .select('id, percentage, salary_id, salaries!inner(user_id, base_salary, currency)')
    .eq('id', parsedId.data)
    .eq('salaries.user_id', user.id)
    .single() as unknown as Promise<{
      data: (Pick<AllocationRow, 'id' | 'percentage' | 'salary_id'> & { salaries: { base_salary: number; currency: string } | { base_salary: number; currency: string }[] | null }) | null
      error: unknown
    }>)

  if (!existing) return { success: false, error: 'Allocation not found or access denied' }
  const salary = Array.isArray(existing.salaries) ? existing.salaries[0] : existing.salaries
  if (!salary) return { success: false, error: 'Allocation not found or access denied' }

  const percentage = parsed.data.percentage ?? existing.percentage
  if (parsed.data.percentage !== undefined) {
    const { data: siblings, error: siblingsError } = await client
      .from('salary_allocations')
      .select('id, percentage')
      .eq('salary_id', existing.salary_id)
    if (siblingsError) return { success: false, error: mapError(siblingsError, 'salaries') }
    const all = (siblings ?? []) as Pick<AllocationRow, 'id' | 'percentage'>[]
    if (!fitsWithinSalary(all, percentage, existing.id)) return overAllocatedError(all, existing.id)
  }

  const { data: updated, error: updateError } = await (client
    .from('salary_allocations')
    .update({ ...parsed.data, allocated_amount: allocationAmount(salary.base_salary, percentage, salary.currency) })
    .eq('id', parsedId.data)
    .select()
    .single() as unknown as Promise<{ data: Database['public']['Tables']['salary_allocations']['Row'] | null; error: { message: string } | null }>)

  if (updateError) return { success: false, error: mapError(updateError, 'salaries') }
  if (!updated) return { success: false, error: 'Failed to update allocation' }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: updated }
}

export async function deleteSalaryAllocationAction(id: unknown): Promise<ActionResult<null>> {
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  const supabase = await createServerSupabase()
  const { user } = await getAuthenticatedUser(supabase)
  if (!user) return { success: false, error: 'Not authenticated' }

  const client = supabase

  const { data: existing } = await (client
    .from('salary_allocations')
    .select('id, salaries!inner(user_id)')
    .eq('id', parsedId.data)
    .eq('salaries.user_id', user.id)
    .single() as unknown as Promise<{ data: { id: string; salaries: { user_id: string } | { user_id: string }[] | null } | null; error: unknown }>)

  if (!existing) return { success: false, error: 'Allocation not found or access denied' }

  const { error } = await (client
    .from('salary_allocations')
    .delete()
    .eq('id', parsedId.data) as unknown as Promise<{ error: { message: string } | null }>)

  if (error) return { success: false, error: mapError(error, 'salaries') }
  revalidatePath('/')
  revalidatePath('/dashboard')
  revalidatePath('/salaries')
  return { success: true, data: null }
}

export async function refreshSalariesAction(): Promise<ActionResult<{ salaries: Database['public']['Tables']['salaries']['Row'][]; salaryAllocations: Database['public']['Tables']['salary_allocations']['Row'][] }>> {
  noStore()
  try {
    // Check if environment variables are set
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      console.error('Missing Supabase environment variables');
      return { success: false, error: 'Missing Supabase configuration' };
    }

    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    type Salary = Database['public']['Tables']['salaries']['Row']
    type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row']
    type SalaryWithAllocations = Salary & { salary_allocations: SalaryAllocation[] }

    const { data: queryData, error: queryError } = await (supabase
      .from('salaries')
      .select('*, salary_allocations(*)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }) as unknown as Promise<{ data: SalaryWithAllocations[] | null; error: unknown }>)

    if (queryError) {
      console.error('Supabase query error:', queryError);
      throw queryError;
    }

    const joinedData = queryData || []

    const salaries = joinedData.map((s) => {
      const rest = { ...s }
      // @ts-expect-error - salary_allocations is on the joined object but not the base Salary
      delete rest.salary_allocations
      return rest as Salary
    })
    const salaryAllocations = joinedData.flatMap((s) => s.salary_allocations || [])

    return {
      success: true,
      data: {
        salaries,
        salaryAllocations
      }
    }
  } catch (err: unknown) {
    console.error('Salaries refresh fail:', err)
    const errorMessage = mapError(err, 'salaries', 'Server error refreshing salaries')
    return { success: false, error: errorMessage }
  }
}

export async function getSalaryByIdAction(id: unknown): Promise<ActionResult<{ salary: Database['public']['Tables']['salaries']['Row']; allocations: Database['public']['Tables']['salary_allocations']['Row'][] }>> {
  noStore()
  const parsedId = parseOrError(uuidSchema, id)
  if (!parsedId.success) return parsedId
  try {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated' }


    type Salary = Database['public']['Tables']['salaries']['Row']
    type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row']
    type SalaryWithAllocations = Salary & { salary_allocations: SalaryAllocation[] }

    const { data: queryData, error: queryError } = await (supabase
      .from('salaries')
      .select('*, salary_allocations(*)')
      .eq('id', parsedId.data)
      .eq('user_id', user.id)
      .single() as unknown as Promise<{ data: SalaryWithAllocations | null; error: unknown }>)

    if (queryError) throw queryError

    const salaryWithAllocations = queryData
    if (!salaryWithAllocations) return { success: false, error: 'Salary not found' }
    
    const { salary_allocations, ...salary } = salaryWithAllocations

    return {
      success: true,
      data: {
        salary,
        allocations: salary_allocations || []
      }
    }
  } catch (err: unknown) {
    console.error('Salary detail fetch fail:', err)
    return { success: false, error: mapError(err, 'salaries', 'Server error fetching salary') }
  }
}

