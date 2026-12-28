import {
  Inter,
  JetBrains_Mono
} from 'next/font/google';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppProviders } from '@/providers/AppProviders';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

// Vercel provides the production domain (without a protocol) at build and run time.
const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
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
  themeColor: '#020617',
  colorScheme: 'dark',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark h-full">
      <body className={`${inter.variable} ${jetbrainsMono.variable} font-sans min-h-full antialiased bg-background text-foreground`}>
        <AppProviders>
          {children}
        </AppProviders>
      </body>
    </html>
  );
}