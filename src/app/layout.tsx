import {
  Inter,
  JetBrains_Mono
} from 'next/font/google';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppProviders } from '@/providers';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

const siteUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : 'http://localhost:3000';

const description =
  'BudgetBuddy helps you track income, expenses, salary allocations and savings goals in one place.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'BudgetBuddy', template: '%s | BudgetBuddy' },
  description,
  applicationName: 'BudgetBuddy',
  icons: { icon: '/logo.png', apple: '/logo.png' },
  openGraph: {
    type: 'website',
    siteName: 'BudgetBuddy',
    title: 'BudgetBuddy',
    description,
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full dark">
      <body className={`${inter.variable} ${jetbrainsMono.variable} font-sans h-full overflow-hidden antialiased bg-background text-foreground`}>
        <AppProviders>
          {children}
        </AppProviders>
      </body>
    </html>
  );
}