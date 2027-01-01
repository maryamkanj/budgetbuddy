'use client';

import { usePathname } from 'next/navigation';
import Sidebar from '@/components/layout/Sidebar';
import { ReactNode } from 'react';
import { DisclaimerFooter } from '@/components/layout/DisclaimerFooter';
import { TimezoneSync } from '@/components/layout/TimezoneSync';

export function ShellLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname === '/login' || pathname === '/register';

  if (isAuthPage) {
    return (
      <main id="main-content" tabIndex={-1} className="min-h-dvh w-full bg-background focus:outline-none">
        {children}
        <DisclaimerFooter />
      </main>
    );
  }

  // Phones scroll the document itself: an inner scroll panel inside a fixed-height
  // shell leaves blank space when the browser's address bar collapses or expands.
  // From md up the sidebar sits beside main, so main becomes the scroll panel.
  return (
    <div className="flex min-h-dvh md:h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <Sidebar />
      <TimezoneSync />
      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 overflow-x-clip md:overflow-y-auto md:overflow-x-hidden focus:outline-none">
        {children}
        <DisclaimerFooter />
      </main>
    </div>
  );
}
