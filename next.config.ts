import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const isDev = process.env.NODE_ENV !== 'production';

// Supabase origin (https + wss) derived from the public project URL.
function supabaseOrigins(): { https: string; wss: string } | null {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    return { https: url.origin, wss: `wss://${url.host}` };
  } catch {
    return null;
  }
}

const supabase = supabaseOrigins();

/**
 * CSP tradeoff: Next.js emits inline bootstrap scripts, so a strict script-src
 * needs per-request nonces (middleware + fully dynamic rendering). For now we
 * allow 'unsafe-inline' for scripts. The rest of the policy is enforced: no
 * outside scripts or connections, no plugins, no framing, no <base> override.
 * Style 'unsafe-inline' is required by Tailwind/framer-motion inline styles.
 */
const csp = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  `style-src 'self' 'unsafe-inline'`,
  `img-src 'self' data: blob:${supabase ? ` ${supabase.https}` : ''}`,
  `font-src 'self' data:`,
  `connect-src 'self'${supabase ? ` ${supabase.https} ${supabase.wss}` : ''}${isDev ? ' ws: http://localhost:*' : ''}`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
