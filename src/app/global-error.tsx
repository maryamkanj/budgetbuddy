'use client';

import { useEffect } from 'react';

// Catches errors in the root layout itself (e.g. AppProviders failing to load
// the profile), which app/error.tsx cannot. It replaces the whole document,
// so it uses plain inline styles instead of the app shell.
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#020617',
          color: '#fafafa',
          fontFamily: 'system-ui, sans-serif',
          textAlign: 'center',
          padding: '1rem',
        }}
      >
        <main>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>BudgetBuddy could not load</h1>
          <p style={{ color: '#a1a1aa', marginBottom: '1.5rem' }}>
            Something went wrong while starting the app. Please try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '0.75rem 2rem',
              borderRadius: '0.75rem',
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
