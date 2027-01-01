export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string
          email: string
          name: string
          subscription_tier: 'Free' | 'Pro' | 'Business'
          stripe_customer_id: string | null
          email_verified: boolean
          avatar_url: string | null
          timezone: string
          currency: 'USD' | 'LBP'
          /** Own LBP-per-USD rate (009); null = the global rate */
          exchange_rate: number | null
          /** Set by the database when exchange_rate changes */
          exchange_rate_updated_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          email: string
          name: string
          subscription_tier?: 'Free' | 'Pro' | 'Business'
          stripe_customer_id?: string | null
          email_verified?: boolean
          avatar_url?: string | null
          timezone?: string
          currency?: 'USD' | 'LBP'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          name?: string
          subscription_tier?: 'Free' | 'Pro' | 'Business'
          stripe_customer_id?: string | null
          email_verified?: boolean
          avatar_url?: string | null
          timezone?: string
          currency?: 'USD' | 'LBP'
          exchange_rate?: number | null
          updated_at?: string
        }
        Relationships: never[]
      }
      categories: {
        Row: {
          id: string
          user_id: string | null
          name: string
          kind: 'expense' | 'saving' | 'allocation' | 'income'
          icon: string | null
          color: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          kind: 'expense' | 'saving' | 'allocation' | 'income'
          icon?: string | null
          color?: string | null
          created_at?: string
        }
        Update: {
          [_ in never]: never
        }
        Relationships: never[]
      }
      /** Legacy (frozen since 004_categories.sql); use `categories` */
      custom_categories: {
        Row: {
          id: string
          user_id: string
          name: string
          type: 'expense' | 'saving' | 'allocation'
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          type: 'expense' | 'saving' | 'allocation'
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          type?: 'expense' | 'saving' | 'allocation'
          created_at?: string
        }
        Relationships: never[]
      }
      wallets: {
        Row: {
          id: string
          user_id: string
          name: string
          kind: 'cash' | 'salary' | 'savings' | 'investment'
          currency: 'USD' | 'LBP'
          opening_balance: number
          /** Made by the migration or as a default; not counted in the plan limit */
          system_created: boolean
          archived_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          kind: 'cash' | 'salary' | 'savings' | 'investment'
          currency: 'USD' | 'LBP'
          opening_balance?: number
          archived_at?: string | null
        }
        Update: {
          name?: string
          kind?: 'cash' | 'salary' | 'savings' | 'investment'
          opening_balance?: number
          archived_at?: string | null
        }
        Relationships: never[]
      }
      transactions: {
        Row: {
          id: string
          user_id: string
          /** Legacy label column, kept in sync from category_id by a DB trigger */
          category: 'Food' | 'Transport' | 'Bills' | 'Entertainment' | 'Other'
          /** Legacy label column, kept in sync from category_id by a DB trigger */
          user_category: string | null
          category_id: string
          amount: number
          currency: 'USD' | 'LBP'
          type: 'Spending' | 'Saving' | 'Income'
          note: string | null
          date: string
          /** Money leaves (Spending, Saving) or enters (Income) this wallet */
          wallet_id: string
          /** Saving only: the wallet the money moves to */
          to_wallet_id: string | null
          /** Saving only: amount credited, in the target wallet's currency */
          to_amount: number | null
          /** Cross-currency saving only: LBP per 1 USD, derived by the DB */
          exchange_rate: number | null
          /** Income only: the salary this payment belongs to */
          salary_id: string | null
          /** Created by this repeating rule (010); unique per rule and date */
          recurring_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          category?: 'Food' | 'Transport' | 'Bills' | 'Entertainment' | 'Other'
          user_category?: string | null
          category_id: string
          amount: number
          currency?: 'USD' | 'LBP'
          type: 'Spending' | 'Saving' | 'Income'
          note?: string | null
          date: string
          /** Omitted: the DB picks the default wallet for the currency */
          wallet_id?: string
          to_wallet_id?: string | null
          to_amount?: number | null
          salary_id?: string | null
          recurring_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          category?: 'Food' | 'Transport' | 'Bills' | 'Entertainment' | 'Other'
          user_category?: string | null
          category_id?: string
          amount?: number
          currency?: 'USD' | 'LBP'
          type?: 'Spending' | 'Saving' | 'Income'
          note?: string | null
          date?: string
          wallet_id?: string
          to_wallet_id?: string | null
          to_amount?: number | null
          salary_id?: string | null
          recurring_id?: string | null
          updated_at?: string
        }
        Relationships: never[]
      }
      goals: {
        Row: {
          id: string
          user_id: string
          title: string
          target_amount: number
          target_currency: 'USD' | 'LBP'
          current_amount: number
          /** Set: progress follows this wallet's balance (kept in step by the database) */
          wallet_id: string | null
          deadline: string
          status: 'Active' | 'Completed' | 'Failed' | 'Overdue'
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          target_amount: number
          target_currency?: 'USD' | 'LBP'
          current_amount?: number
          wallet_id?: string | null
          deadline: string
          status?: 'Active' | 'Completed' | 'Failed' | 'Overdue'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          target_amount?: number
          target_currency?: 'USD' | 'LBP'
          current_amount?: number
          wallet_id?: string | null
          deadline?: string
          status?: 'Active' | 'Completed' | 'Failed' | 'Overdue'
          updated_at?: string
        }
        Relationships: never[]
      }
      salaries: {
        Row: {
          id: string
          user_id: string
          name: string | null
          salary_name: string | null
          company_name: string | null
          base_salary: number
          currency: 'USD' | 'LBP'
          /** The wallet this salary is paid into */
          wallet_id: string | null
          /** Usual day of the month it is paid (1-31) */
          pay_day: number | null
          created_at: string
          updated_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          name?: string | null
          salary_name?: string | null
          company_name?: string | null
          base_salary: number
          currency?: 'USD' | 'LBP'
          wallet_id?: string | null
          pay_day?: number | null
          created_at?: string
          updated_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          name?: string | null
          salary_name?: string | null
          company_name?: string | null
          base_salary?: number
          currency?: 'USD' | 'LBP'
          wallet_id?: string | null
          pay_day?: number | null
          updated_at?: string | null
        }
        Relationships: never[]
      }
      salary_allocations: {
        Row: {
          id: string
          salary_id: string
          /** Kept in step with category_id by a DB trigger (008) */
          category: string
          /** The expense category this budget counts (null: plan line, e.g. Savings) */
          category_id: string | null
          percentage: number
          allocated_amount: number
          created_at: string
        }
        Insert: {
          id?: string
          salary_id: string
          category: string
          category_id?: string | null
          percentage: number
          allocated_amount: number
          created_at?: string
        }
        Update: {
          id?: string
          salary_id?: string
          category?: string
          category_id?: string | null
          percentage?: number
          allocated_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: 'salary_allocations_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'salary_allocations_salary_id_fkey'
            columns: ['salary_id']
            isOneToOne: false
            referencedRelation: 'salaries'
            referencedColumns: ['id']
          }
        ]
      }
      recurring_transactions: {
        Row: {
          id: string
          user_id: string
          type: 'Spending' | 'Saving' | 'Income'
          /** Normal rule only; null on a salary rule */
          wallet_id: string | null
          to_wallet_id: string | null
          category_id: string | null
          amount: number | null
          currency: 'USD' | 'LBP' | null
          day_of_month: number | null
          note: string | null
          /** Salary rule: record this salary automatically on its pay day */
          salary_id: string | null
          start_date: string
          end_date: string | null
          /** The last due day handled (created or skipped) */
          last_created_on: string | null
          paused: boolean
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          type: 'Spending' | 'Saving' | 'Income'
          wallet_id?: string | null
          to_wallet_id?: string | null
          category_id?: string | null
          amount?: number | null
          currency?: 'USD' | 'LBP' | null
          day_of_month?: number | null
          note?: string | null
          salary_id?: string | null
          start_date: string
          end_date?: string | null
          last_created_on?: string | null
          paused?: boolean
          created_at?: string
        }
        Update: {
          last_created_on?: string | null
          paused?: boolean
          end_date?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          id: string
          user_id: string
          tier: 'Free' | 'Pro' | 'Business'
          status: 'active' | 'cancelled' | 'past_due'
          stripe_subscription_id: string | null
          stripe_price_id: string | null
          current_period_start: string | null
          current_period_end: string | null
          cancel_at_period_end: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          tier: 'Free' | 'Pro' | 'Business'
          status?: 'active' | 'cancelled' | 'past_due'
          stripe_subscription_id?: string | null
          stripe_price_id?: string | null
          current_period_start?: string | null
          current_period_end?: string | null
          cancel_at_period_end?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          tier?: 'Free' | 'Pro' | 'Business'
          status?: 'active' | 'cancelled' | 'past_due'
          stripe_subscription_id?: string | null
          stripe_price_id?: string | null
          current_period_start?: string | null
          current_period_end?: string | null
          cancel_at_period_end?: boolean
          updated_at?: string
        }
        Relationships: never[]
      }
      usage_tracking: {
        Row: {
          id: string
          user_id: string
          metric: 'transactions' | 'goals' | 'salaries' | 'team_members'
          count: number
          period_start: string
          period_end: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          metric: 'transactions' | 'goals' | 'salaries' | 'team_members'
          count?: number
          period_start: string
          period_end: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          metric?: 'transactions' | 'goals' | 'salaries' | 'team_members'
          count?: number
          period_start?: string
          period_end?: string
        }
        Relationships: never[]
      }
      system_config: {
        Row: {
          id: string
          key: string
          value: string
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          key: string
          value: string
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          key?: string
          value?: string
          description?: string | null
          updated_at?: string
        }
        Relationships: never[]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_wallet_balances: {
        Args: Record<string, never>
        Returns: {
          wallet_id: string
          balance: number
        }[]
      }
      wallet_balance: {
        Args: { p_wallet: string }
        Returns: number
      }
      get_wallet_flow: {
        Args: {
          p_wallet: string
          p_from: string
          p_to: string
        }
        Returns: {
          income: number
          spending: number
          transfers_in: number
          transfers_out: number
        }[]
      }
      get_transaction_aggregates: {
        Args: {
          p_from: string
          p_to: string
          p_bucket?: 'week' | 'month'
        }
        Returns: {
          bucket_start: string
          type: 'Spending' | 'Saving' | 'Income'
          category_label: string
          currency: 'USD' | 'LBP'
          total: number
          tx_count: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
