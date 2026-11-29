import { Database } from '@/types/database';

// System default categories live in the `categories` table (user_id NULL),
// seeded by supabase/migrations/004_categories.sql.
export type Category = Database['public']['Tables']['categories']['Row'];
export type CategoryKind = Category['kind'];
