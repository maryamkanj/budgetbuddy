/**
 * The caller's IP for rate limiting. Netlify sets x-nf-client-connection-ip
 * itself; x-forwarded-for can be prefilled by the client, so it comes last.
 */
export function clientIp(headers: { get(name: string): string | null }): string {
  return (
    headers.get('x-nf-client-connection-ip') ||
    headers.get('x-real-ip') ||
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  )
}
