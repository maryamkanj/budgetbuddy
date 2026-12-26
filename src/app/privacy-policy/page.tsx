import type { Metadata } from 'next';
import Link from 'next/link';
import { Shield, Lock, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';

export const metadata: Metadata = { title: 'Privacy Policy' };

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground pb-20">
      <PageContainer maxWidth="4xl">
        <PageHeader
          title="Privacy Policy"
          description="BudgetBuddy is a portfolio project, not a commercial financial service."
          icon={Shield}
          action={
            <Button asChild variant="ghost" className="hover:bg-secondary flex items-center gap-2 border border-border rounded-xl">
              <Link href="/settings?tab=data">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Settings
              </Link>
            </Button>
          }
        />

        <div className="space-y-8">
          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl">
                <Lock className="h-5 w-5 text-primary-text" aria-hidden="true" />
                How your data is protected
              </CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground leading-relaxed">
              <ul className="list-disc pl-5 space-y-2">
                <li>Row Level Security in the database means each account can only read and change its own rows.</li>
                <li>No card or bank details are stored. You only enter amounts and descriptions yourself.</li>
                <li>You can export your data as CSV, or permanently delete your account and data, from Settings.</li>
              </ul>
            </CardContent>
          </Card>

          <section className="space-y-4">
            <h2 className="text-2xl font-bold">What we store</h2>
            <p className="text-muted-foreground">
              Your name, email address, and the data you enter: transactions, goals, salaries and allocations, and your categories and currency preference.
              Data is stored with Supabase (database and authentication). Error diagnostics may be logged to help fix bugs.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-bold">How it is used</h2>
            <p className="text-muted-foreground">
              Only to show your own dashboard, reports and goals. The data is not sold, and there is no advertising or analytics tracking.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-bold">Your choices</h2>
            <p className="text-muted-foreground">
              Export your data or delete your account from Settings. Deleting your account removes your profile and the data linked to it.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-bold">Plans and payments</h2>
            <p className="text-muted-foreground">
              The plans page is a demo. No payments are taken and no payment details are collected.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-bold">Not financial advice</h2>
            <p className="text-muted-foreground">
              BudgetBuddy is a personal budgeting tool built as a portfolio project. Nothing in it is financial, tax or investment advice, and no security system is perfectly safe.
            </p>
          </section>
        </div>
      </PageContainer>
    </div>
  );
}
