'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Table2 } from 'lucide-react';

interface ChartFigureProps {
  /** Short name, read by screen readers: "Spending by category". */
  label: string;
  /** One-sentence text alternative with the key facts. */
  summary: string;
  /** Column headers of the data table. */
  columns: string[];
  /** Table rows (already formatted strings). */
  rows: string[][];
  children: React.ReactNode;
}

/**
 * Wraps a chart with a text alternative and a real data table.
 * The table is visually hidden until "Show data" is pressed; it is always
 * available to screen readers, so colour is never the only way to read the chart.
 */
export function ChartFigure({ label, summary, columns, rows, children }: ChartFigureProps) {
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  const summaryId = useId();

  return (
    <figure className="space-y-2" aria-label={label} aria-describedby={summaryId}>
      <p id={summaryId} className="sr-only">{summary}</p>
      {children}
      <figcaption className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 text-xs text-muted-foreground"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable(v => !v)}
        >
          <Table2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {showTable ? 'Hide data' : 'Show data'}
        </Button>
      </figcaption>
      <div id={tableId} className={showTable ? 'overflow-x-auto rounded-lg border border-border' : 'sr-only'}>
        <table className="w-full text-sm">
          <caption className="sr-only">{label}</caption>
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              {columns.map((c, i) => (
                <th key={c} scope="col" className={`px-3 py-2 font-medium ${i > 0 ? 'text-right' : ''}`}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-b border-border/50 last:border-0">
                {row.map((cell, i) => (
                  i === 0
                    ? <th key={i} scope="row" className="px-3 py-2 text-left font-medium">{cell}</th>
                    : <td key={i} className="px-3 py-2 text-right font-mono">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
