/**
 * Returns `path` only if it is a safe same-origin relative path.
 * Rejects absolute URLs, protocol-relative ("//host"), backslash tricks and control characters.
 */
export function safeRedirect(path: string | null | undefined, fallback = '/dashboard'): string {
  if (!path || typeof path !== 'string') return fallback
  if (!path.startsWith('/')) return fallback
  if (path.startsWith('//') || path.startsWith('/\\')) return fallback
  if (/[\x00-\x1f\x7f\\]/.test(path)) return fallback
  // Never bounce back to an auth page
  if (path.startsWith('/login') || path.startsWith('/register')) return fallback
  return path
}

/** Client-side: read ?redirectTo= from the current URL and validate it. */
export function getPostLoginRedirect(): string {
  if (typeof window === 'undefined') return '/dashboard'
  return safeRedirect(new URLSearchParams(window.location.search).get('redirectTo'))
}
