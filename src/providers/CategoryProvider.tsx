'use client'

import { createContext, useContext, useState, useCallback, ReactNode, useEffect, useMemo } from 'react';
import { useSupabaseAuth } from './SupabaseAuthProvider'
import {
    getCategories,
    addCategory as apiAddCategory,
    deleteCategory as apiDeleteCategory
} from '@/lib/actions/categories'
import { Category, CategoryKind } from '@/lib/actions/categoryConstants'
import { categoryNameMap, sortCategories } from '@/lib/utils/category'

interface CategoryContextType {
    /** System defaults + the user's own categories */
    categories: Category[]
    /** id -> name, for labelling transactions */
    categoryNames: Map<string, string>
    refreshCategories: () => Promise<void>
    addCategory: (name: string, kind?: CategoryKind) => Promise<Category>
    deleteCategory: (id: string) => Promise<void>
}

const CategoryContext = createContext<CategoryContextType | undefined>(undefined)

export function CategoryProvider({
    children,
    initialCategories = []
}: {
    children: ReactNode,
    initialCategories?: Category[]
}) {
    const { userProfile, loading: authLoading } = useSupabaseAuth()
    const [categories, setCategories] = useState<Category[]>(initialCategories)

    const refreshCategories = useCallback(async () => {
        if (!userProfile) return
        try {
            setCategories(await getCategories())
        } catch (err) {
            console.error('Error refreshing categories:', err)
        }
    }, [userProfile])

    const isEmpty = categories.length === 0

    useEffect(() => {
        if (!userProfile && !authLoading) {
            setCategories([])
        } else if (userProfile && isEmpty) {
            // System defaults always exist, so an empty list means "not loaded yet"
            // (e.g. signed in without a full server render)
            void refreshCategories()
        }
    }, [userProfile, authLoading, isEmpty, refreshCategories])

    const addCategory = useCallback(async (name: string, kind: CategoryKind = 'allocation') => {
        if (!userProfile) throw new Error('User not authenticated')

        const result = await apiAddCategory(name, kind)
        if (!result.success) throw new Error(result.error)

        setCategories(prev =>
            prev.some(c => c.id === result.data.id) ? prev : sortCategories([...prev, result.data])
        )
        return result.data
    }, [userProfile]);

    const deleteCategory = useCallback(async (id: string) => {
        if (!userProfile) throw new Error('User not authenticated')

        const result = await apiDeleteCategory(id)
        if (!result.success) throw new Error(result.error)
        setCategories(prev => prev.filter(c => c.id !== id))
    }, [userProfile]);

    const categoryNames = useMemo(() => categoryNameMap(categories), [categories])

    const value = useMemo(() => ({
        categories,
        categoryNames,
        refreshCategories,
        addCategory,
        deleteCategory,
    }), [categories, categoryNames, refreshCategories, addCategory, deleteCategory]);

    return (
        <CategoryContext.Provider value={value}>
            {children}
        </CategoryContext.Provider>
    )
}

export function useCategories() {
    const context = useContext(CategoryContext)
    if (context === undefined) {
        throw new Error('useCategories must be used within a CategoryProvider')
    }
    return context
}
