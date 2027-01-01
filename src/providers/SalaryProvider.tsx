'use client'

import { createContext, useContext, useState, useCallback, ReactNode, useEffect, useMemo } from 'react'
import { useSupabaseAuth } from './SupabaseAuthProvider'
import { Database } from '@/types/database'
import type { AllocationCreateInput, AllocationUpdateInput } from '@/lib/validation/allocation'
import type { SalaryCreateInput, SalaryUpdateInput } from '@/lib/validation/salary'
import type { SalaryDeleteResult } from '@/lib/utils/salaryPay'
import {
    createSalaryAction,
    type CreatedSalary,
    updateSalaryAction, 
    deleteSalaryAction,
    createSalaryAllocationAction,
    updateSalaryAllocationAction,
    deleteSalaryAllocationAction
} from '@/lib/actions/salaries'

type Salary = Database['public']['Tables']['salaries']['Row']
type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row']

interface SalaryContextType {
    salaries: Salary[]
    salaryAllocations: SalaryAllocation[]
    createSalary: (data: SalaryCreateInput) => Promise<CreatedSalary>
    updateSalary: (id: string, data: SalaryUpdateInput) => Promise<Salary>
    deleteSalary: (id: string) => Promise<SalaryDeleteResult>
    createSalaryAllocation: (data: AllocationCreateInput) => Promise<SalaryAllocation>
    updateSalaryAllocation: (id: string, data: AllocationUpdateInput) => Promise<SalaryAllocation>
    deleteSalaryAllocation: (id: string) => Promise<void>
    initializeSalaries: (salaries: Salary[], allocations: SalaryAllocation[]) => void
}

const SalaryContext = createContext<SalaryContextType | undefined>(undefined)

/** Client copy of salaries and allocations (seeded by initializeSalaries) plus mutations. */
export function SalaryProvider({ children }: { children: ReactNode }) {
    const { userProfile, loading: authLoading } = useSupabaseAuth()
    const [salaries, setSalaries] = useState<Salary[]>([])
    const [salaryAllocations, setSalaryAllocations] = useState<SalaryAllocation[]>([])
    const createSalary = useCallback(async (salaryData: SalaryCreateInput) => {
        const result = await createSalaryAction(salaryData);
        if (!result.success) throw new Error(result.error);
        setSalaries(prev => [result.data.salary, ...prev]);
        return result.data;
    }, []);

    const updateSalary = useCallback(async (id: string, salaryData: SalaryUpdateInput) => {
        const result = await updateSalaryAction(id, salaryData);
        if (!result.success) throw new Error(result.error);
        setSalaries(prev => prev.map(s => s.id === id ? result.data : s));
        return result.data;
    }, []);

    const deleteSalary = useCallback(async (id: string) => {
        const result = await deleteSalaryAction(id);
        if (!result.success) throw new Error(result.error);
        setSalaries(prev => prev.filter(s => s.id !== id));
        setSalaryAllocations(prev => prev.filter(a => a.salary_id !== id));
        return result.data;
    }, []);

    const createSalaryAllocation = useCallback(async (data: AllocationCreateInput) => {
        const result = await createSalaryAllocationAction(data);
        if (!result.success) throw new Error(result.error);
        setSalaryAllocations(prev => [...prev, result.data]);
        return result.data;
    }, []);

    const updateSalaryAllocation = useCallback(async (id: string, data: AllocationUpdateInput) => {
        const result = await updateSalaryAllocationAction(id, data);
        if (!result.success) throw new Error(result.error);
        setSalaryAllocations(prev => prev.map(a => a.id === id ? result.data : a));
        return result.data;
    }, []);

    const deleteSalaryAllocation = useCallback(async (id: string) => {
        const result = await deleteSalaryAllocationAction(id);
        if (!result.success) throw new Error(result.error);
        setSalaryAllocations(prev => prev.filter(a => a.id !== id));
    }, []);

    const initializeSalaries = useCallback((initialData: Salary[], initialAllocations: SalaryAllocation[]) => {
        setSalaries(initialData)
        setSalaryAllocations(initialAllocations)
    }, [])

    useEffect(() => {
        if (!userProfile && !authLoading) {
            setSalaries([])
            setSalaryAllocations([])
        }
    }, [userProfile, authLoading])

    const value = useMemo(() => ({
        salaries,
        salaryAllocations,
        createSalary,
        updateSalary,
        deleteSalary,
        createSalaryAllocation,
        updateSalaryAllocation,
        deleteSalaryAllocation,
        initializeSalaries
    }), [salaries, salaryAllocations, createSalary, updateSalary, deleteSalary, createSalaryAllocation, updateSalaryAllocation, deleteSalaryAllocation, initializeSalaries])

    return (
        <SalaryContext.Provider value={value}>
            {children}
        </SalaryContext.Provider>
    )
}

export function useSalaries() {
    const context = useContext(SalaryContext)
    if (context === undefined) {
        throw new Error('useSalaries must be used within a SalaryProvider')
    }
    return context
}
