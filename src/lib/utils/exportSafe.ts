/**
 * Helpers for safely putting user-controlled text into exported files.
 */

/** Plain-text sanitiser for PDF output (jsPDF's built-in fonts are Latin-1 only). */
export function sanitizeText(value: unknown, max = 80): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[^ -~ -ÿ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Escape one CSV cell: neutralise spreadsheet formulas, quote, double quotes. */
export function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
