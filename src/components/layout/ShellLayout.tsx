'use client';

import { usePathname } from 'next/navigation';
import Sidebar from '@/components/layout/Sidebar';
import { ReactNode } from 'react';
import { DisclaimerFooter } from '@/components/layout/DisclaimerFooter';

export function ShellLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname === '/login' || pathname === '/register';

  if (isAuthPage) {
    return (
      <main id="main-content" tabIndex={-1} className="h-dvh w-full overflow-y-auto bg-background focus:outline-none">
        {children}
        <DisclaimerFooter />
      </main>
    );
  }

  return (
    <div className="flex h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <Sidebar />
      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden focus:outline-none">
        {children}
        <DisclaimerFooter />
      </main>
    </div>
  );
}
