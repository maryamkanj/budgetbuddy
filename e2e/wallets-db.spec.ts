import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { adminClient } from './env';
import { createUser, type TestUser } from './users';

// Database rules from supabase/migrations/006_wallets.sql, tested straight
// against the Supabase API as two signed-in users (no browser, no app code),
// which is exactly what someone bypassing the app could do.

function publicEnv() {
  const file = path.resolve(__dirname, '..', '.env');
  const env: Record<string, string> = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const i = line.indexOf('=');
      if (i > 0 && !line.startsWith('#')) env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, '');
    }
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error('Needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY');
  return { url, anon };
}

async function signedIn(user: TestUser): Promise<SupabaseClient> {
  const { url, anon } = publicEnv();
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw new Error(`sign-in failed: ${error.message}`);
  return client;
}

const today = new Date().toISOString().slice(0, 10);
let A: TestUser, B: TestUser;
let a: SupabaseClient, b: SupabaseClient;
let cat: { expense: string; saving: string; income: string };

async function wallet(client: SupabaseClient, userId: string, fields: Record<string, unknown>) {
  const { data, error } = await client.from('wallets').insert({ user_id: userId, ...fields }).select().single();
  if (error) throw new Error(`wallet insert failed: ${error.message}`);
  return data as { id: string; system_created: boolean };
}

async function balances(client: SupabaseClient): Promise<Record<string, number>> {
  const { data, error } = await client.rpc('get_wallet_balances');
  if (error) throw error;
  return Object.fromEntries((data as { wallet_id: string; balance: number }[]).map((r) => [r.wallet_id, Number(r.balance)]));
}

const tx = (userId: string, fields: Record<string, unknown>) => ({
  user_id: userId, currency: 'USD', amount: 10, date: today, category_id: cat.expense, type: 'Spending', ...fields,
});

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  A = await createUser();
  B = await createUser();
  a = await signedIn(A);
  b = await signedIn(B);
  const { data, error } = await adminClient().from('categories').select('id, name, kind').is('user_id', null).eq('name', 'Other');
  if (error) throw error;
  const by = (kind: string) => data!.find((c) => c.kind === kind)!.id as string;
  cat = { expense: by('expense'), saving: by('saving'), income: by('income') };
});

test('balances follow opening + income + transfers in - spending - transfers out', async () => {
  const main = await wallet(a, A.id, { name: 'Pay', kind: 'salary', currency: 'USD', opening_balance: 100 });
  const save = await wallet(a, A.id, { name: 'Savings', kind: 'savings', currency: 'USD' });
  const lbp = await wallet(a, A.id, { name: 'Cash LBP', kind: 'cash', currency: 'LBP' });

  const rows = [
    tx(A.id, { type: 'Income', category_id: cat.income, wallet_id: main.id, amount: 1000 }),
    tx(A.id, { wallet_id: main.id, amount: 30.1 }),
    tx(A.id, { type: 'Saving', category_id: cat.saving, wallet_id: main.id, to_wallet_id: save.id, amount: 200 }),
    tx(A.id, { type: 'Saving', category_id: cat.saving, wallet_id: main.id, to_wallet_id: lbp.id, amount: 10, to_amount: 895000 }),
  ];
  const { data, error } = await a.from('transactions').insert(rows).select('type, to_amount, exchange_rate');
  expect(error).toBeNull();
  // same currency: to_amount forced to amount; cross currency: rate derived (LBP per USD)
  expect(Number(data![2].to_amount)).toBe(200);
  expect(data![2].exchange_rate).toBeNull();
  expect(Number(data![3].exchange_rate)).toBe(89500);

  const bal = await balances(a);
  expect(bal[main.id]).toBe(859.9); // 100 + 1000 - 30.1 - 200 - 10
  expect(bal[save.id]).toBe(200);
  expect(bal[lbp.id]).toBe(895000);

  const { data: flow, error: flowError } = await a.rpc('get_wallet_flow', { p_wallet: main.id, p_from: today, p_to: today });
  expect(flowError).toBeNull();
  expect(Object.fromEntries(Object.entries(flow![0]).map(([k, v]) => [k, Number(v)])))
    .toEqual({ income: 1000, spending: 30.1, transfers_in: 0, transfers_out: 210 });
});

test('user B cannot read, change or use user A\'s wallets', async () => {
  const { data: aw } = await a.from('wallets').select('id').eq('name', 'Pay').single();
  const { data: bw } = await b.from('wallets').insert({ user_id: B.id, name: 'Mine', kind: 'cash', currency: 'USD' }).select().single();

  expect((await b.from('wallets').select('id').eq('id', aw!.id)).data).toEqual([]);
  expect((await b.rpc('get_wallet_balances')).data!.map((r: { wallet_id: string }) => r.wallet_id)).toEqual([bw!.id]);
  expect((await b.rpc('get_wallet_flow', { p_wallet: aw!.id, p_from: today, p_to: today })).error?.message).toBe('Wallet not found');

  const upd = await b.from('wallets').update({ opening_balance: 1e9 }).eq('id', aw!.id).select();
  expect(upd.data).toEqual([]);
  const del = await b.from('wallets').delete().eq('id', aw!.id).select();
  expect(del.data).toEqual([]);
  expect((await b.from('wallets').insert({ user_id: A.id, name: 'Planted', kind: 'cash', currency: 'USD' })).error).not.toBeNull();

  // spending from A's wallet, or transferring into it
  const spendA = await b.from('transactions').insert(tx(B.id, { wallet_id: aw!.id }));
  expect(spendA.error?.message).toBe('Wallet not found');
  const intoA = await b.from('transactions').insert(
    tx(B.id, { type: 'Saving', category_id: cat.saving, wallet_id: bw!.id, to_wallet_id: aw!.id }));
  expect(intoA.error?.message).toBe('Wallet not found');
  expect((await balances(a))[aw!.id]).toBe(859.9);
});

test('rule violations are rejected with a readable message', async () => {
  const { data: ws } = await a.from('wallets').select('id, name');
  const id = (name: string) => ws!.find((w) => w.name === name)!.id as string;
  const salary = await a.from('salaries').insert({ user_id: A.id, salary_name: 'Job', base_salary: 1000, currency: 'USD' }).select().single();
  expect(salary.error).toBeNull();

  const cases: [string, Record<string, unknown>][] = [
    ['The currency must match the wallet\'s currency', { wallet_id: id('Pay'), currency: 'LBP' }],
    ['Choose the wallet the money goes to', { type: 'Saving', category_id: cat.saving, wallet_id: id('Pay') }],
    ['Choose two different wallets', { type: 'Saving', category_id: cat.saving, wallet_id: id('Pay'), to_wallet_id: id('Pay') }],
    ['Enter the amount received', { type: 'Saving', category_id: cat.saving, wallet_id: id('Pay'), to_wallet_id: id('Cash LBP') }],
    ['Only a saving moves money to another wallet', { wallet_id: id('Pay'), to_wallet_id: id('Savings') }],
    ['Only income can be linked to a salary', { wallet_id: id('Pay'), salary_id: salary.data!.id }],
  ];
  for (const [message, fields] of cases) {
    const { error } = await a.from('transactions').insert(tx(A.id, fields));
    expect(error?.code, message).toBe('BB400');
    expect(error?.message).toBe(message);
  }

  // a salary payment into A's own wallet works; B cannot link A's salary
  const pay = await a.from('transactions').insert(
    tx(A.id, { type: 'Income', category_id: cat.income, wallet_id: id('Pay'), salary_id: salary.data!.id }));
  expect(pay.error).toBeNull();
  const { data: bw } = await b.from('wallets').select('id').single();
  const stolen = await b.from('transactions').insert(
    tx(B.id, { type: 'Income', category_id: cat.income, wallet_id: bw!.id, salary_id: salary.data!.id }));
  expect(stolen.error?.message).toBe('Salary not found');

  // archived wallets cannot receive new transactions; used wallets cannot be deleted
  await a.from('wallets').update({ archived_at: new Date().toISOString() }).eq('id', id('Cash LBP'));
  const archived = await a.from('transactions').insert(tx(A.id, { wallet_id: id('Cash LBP'), currency: 'LBP', amount: 5000 }));
  expect(archived.error?.message).toBe('This wallet is archived');
  const del = await a.from('wallets').delete().eq('id', id('Pay'));
  expect(del.error?.code).toBe('23503');
  const currency = await a.from('wallets').update({ currency: 'LBP' }).eq('id', id('Pay'));
  expect(currency.error?.message).toBe('The currency of a wallet in use cannot change');
});

test('deleting a salary keeps its payments as plain income', async () => {
  const { data: s } = await a.from('salaries').select('id').eq('salary_name', 'Job').single();
  const before = await balances(a);
  const { error } = await a.from('salaries').delete().eq('id', s!.id);
  expect(error).toBeNull();
  const { data: rows } = await a.from('transactions').select('salary_id').eq('type', 'Income');
  expect(rows!.every((r) => r.salary_id === null)).toBe(true);
  expect(await balances(a)).toEqual(before);
});

test('old clients without wallets still work, and system wallets do not count toward the Free limit', async () => {
  const C = await createUser();
  const c = await signedIn(C);

  // the app as deployed before step 28: no wallet fields at all
  const legacy = await c.from('transactions').insert([
    { user_id: C.id, type: 'Spending', category_id: cat.expense, amount: 5, currency: 'USD', date: today },
    { user_id: C.id, type: 'Saving', category_id: cat.saving, amount: 7, currency: 'USD', date: today },
  ]).select('wallet_id, to_wallet_id, to_amount');
  expect(legacy.error).toBeNull();
  const { data: defaults } = await c.from('wallets').select('id, name, kind, system_created').order('name');
  expect(defaults).toEqual([
    expect.objectContaining({ name: 'Main (USD)', kind: 'cash', system_created: true }),
    expect.objectContaining({ name: 'Savings (USD)', kind: 'savings', system_created: true }),
  ]);
  expect(Number(legacy.data![1].to_amount)).toBe(7);

  // a user cannot forge system_created
  const forged = await wallet(c, C.id, { name: 'One', kind: 'cash', currency: 'USD', system_created: true });
  expect(forged.system_created).toBe(false);
  await wallet(c, C.id, { name: 'Two', kind: 'cash', currency: 'USD' });
  await wallet(c, C.id, { name: 'Three', kind: 'cash', currency: 'LBP' });
  const fourth = await c.from('wallets').insert({ user_id: C.id, name: 'Four', kind: 'cash', currency: 'USD' });
  expect(fourth.error?.code).toBe('BB400');
  expect(fourth.error?.message).toMatch(/wallet limit/);

  // archiving frees a slot; bringing it back while full is refused
  await c.from('wallets').update({ archived_at: new Date().toISOString() }).eq('name', 'One');
  expect((await c.from('wallets').insert({ user_id: C.id, name: 'Four', kind: 'cash', currency: 'USD' })).error).toBeNull();
  const back = await c.from('wallets').update({ archived_at: null }).eq('name', 'One');
  expect(back.error?.message).toMatch(/wallet limit/);

  // an old client changing the currency moves the row to the default wallet of the new one
  const { data: row } = await c.from('transactions').select('id').eq('type', 'Spending').single();
  const moved = await c.from('transactions').update({ currency: 'LBP', amount: 450000 }).eq('id', row!.id).select('wallet_id').single();
  expect(moved.error).toBeNull();
  const { data: lbpWallet } = await c.from('wallets').select('id').eq('name', 'Three').single();
  expect(moved.data!.wallet_id).toBe(lbpWallet!.id);
});

test('deleting an account removes its wallets and transactions', async () => {
  const D = await createUser();
  const d = await signedIn(D);
  const w = await wallet(d, D.id, { name: 'Pay', kind: 'salary', currency: 'USD' });
  await d.from('salaries').insert({ user_id: D.id, salary_name: 'Job', base_salary: 10, currency: 'USD', wallet_id: w.id });
  await d.from('transactions').insert(tx(D.id, { wallet_id: w.id }));
  const { error } = await adminClient().auth.admin.deleteUser(D.id);
  expect(error).toBeNull();
  const { count } = await adminClient().from('wallets').select('id', { count: 'exact', head: true }).eq('user_id', D.id);
  expect(count).toBe(0);
});
