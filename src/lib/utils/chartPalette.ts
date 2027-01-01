/**
 * The validated categorical chart palette. Fixed order, never cycled: at most
 * CHART_COLORS.length named series get a colour, the rest fold into "Other".
 */
export const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'] as const
export const OTHER_COLOR = 'var(--chart-other)'

/**
 * Colour per item id: the largest CHART_COLORS.length items get the palette in
 * order of size (ties keep the input order), every other item gets OTHER_COLOR.
 */
export function colorsBySize<T>(items: readonly T[], id: (item: T) => string, size: (item: T) => number): Map<string, string> {
  const ranked = items.map((item, index) => ({ item, index })).sort((a, b) => size(b.item) - size(a.item) || a.index - b.index)
  return new Map(ranked.map(({ item }, rank) => [id(item), rank < CHART_COLORS.length ? CHART_COLORS[rank] : OTHER_COLOR]))
}
