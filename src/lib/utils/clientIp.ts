/**
 * The caller's IP for rate limiting. Vercel sets x-real-ip and x-forwarded-for
 * itself, overwriting anything the client sent. Headers it does not set can be
 * forged by the caller, so none of them are trusted here.
 */
export function clientIp(headers: { get(name: string): string | null }): string {
  return (
    headers.get('x-real-ip') ||
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  )
}
