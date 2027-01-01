import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { withBalances, type WalletWithBalance } from '@/lib/utils/wallets';

type Client = SupabaseClient<Database>;

/** Every wallet of the user (archived included, oldest first) with its computed balance. */
export async function fetchWalletsWithBalances(supabase: Client, userId: string): Promise<WalletWithBalance[]> {
  const [walletsRes, balancesRes] = await Promise.all([
    supabase.from('wallets').select('*').eq('user_id', userId).order('created_at').order('id'),
    supabase.rpc('get_wallet_balances'),
  ]);
  if (walletsRes.error) throw walletsRes.error;
  if (balancesRes.error) throw balancesRes.error;
  return withBalances(walletsRes.data ?? [], balancesRes.data ?? []);
}
