import { formatCurrency } from '@/lib/utils/financial';
import { sanitizeText } from '@/lib/utils/exportSafe';
import type { MonthlyReport } from '@/lib/utils/reportData';

interface AnnualPdfInput {
  year: string;
  userName: string | undefined;
  summary: { saved: number; spent: number; net: number; netRatio: number };
  completedGoals: number;
  reports: MonthlyReport[];
}

/** Builds and downloads the annual summary. jsPDF is loaded only when asked for. */
export async function exportAnnualPdf({ year, userName, summary, completedGoals, reports }: AnnualPdfInput) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF();

  doc.setFontSize(22);
  doc.setTextColor(0, 0, 0);
  doc.text(`Annual Financial Summary - ${year}`, 14, 22);
  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(`User: ${sanitizeText(userName, 60) || 'BudgetBuddy User'}`, 14, 30);
  doc.text(`Exported on: ${new Date().toLocaleDateString()}`, 14, 35);

  doc.setFontSize(14);
  doc.setTextColor(0, 0, 0);
  doc.text('Performance Summary', 14, 48);

  doc.setFontSize(11);
  doc.text(`Total Saved: ${formatCurrency(summary.saved, 'USD')}`, 14, 56);
  doc.text(`Total Spent: ${formatCurrency(summary.spent, 'USD')}`, 14, 62);
  doc.text(`Net Difference: ${formatCurrency(summary.net, 'USD')}`, 14, 68);
  doc.text(`Savings Kept: ${summary.netRatio.toFixed(1)}%`, 14, 74);
  doc.text(`Financial Goals Completed: ${completedGoals}`, 14, 80);

  doc.setFontSize(14);
  doc.text('Monthly Breakdown', 14, 95);

  autoTable(doc, {
    startY: 100,
    head: [['Month', 'Saved', 'Spent', 'Net', 'Kept']],
    body: reports.map(r => [
      sanitizeText(r.month, 20),
      formatCurrency(r.saved, 'USD'),
      formatCurrency(r.spent, 'USD'),
      formatCurrency(r.net, 'USD'),
      `${r.netRatio.toFixed(1)}%`
    ]),
    theme: 'grid',
    headStyles: { fillColor: [37, 99, 235] }, // the app's primary blue, #2563eb
  });

  doc.save(`budgetbuddy-annual-summary-${year}.pdf`);
}
