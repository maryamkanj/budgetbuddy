export const NETWORK_ERROR_MESSAGE = 'Could not reach the server. Check your connection and try again.'

/**
 * Text for an error toast. A failed request (offline, or the browser's own
 * "Failed to fetch" TypeError) gets a plain network message instead of the
 * browser's wording; any other Error keeps its message.
 */
export function errorMessage(err: unknown, fallback: string): string {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  if (offline || (err instanceof TypeError && /fetch|network|load failed/i.test(err.message))) {
    return NETWORK_ERROR_MESSAGE
  }
  return err instanceof Error && err.message ? err.message : fallback
}
