import { formatCurrency } from '@/lib/utils/financial';
import { sanitizeText } from '@/lib/utils/exportSafe';
import type { CategoryTrend, MonthlyReport, WalletSpending } from '@/lib/utils/reportData';

interface AnnualPdfInput {
  year: string;
  userName: string | undefined;
  summary: { income: number; spent: number; saved: number; net: number; savingsRate: number | null };
  completedGoals: number;
  reports: MonthlyReport[];
  wallets: WalletSpending[];
  trends: CategoryTrend[];
}

const pct = (rate: number | null) => (rate === null ? '-' : `${rate.toFixed(1)}%`);

/** Builds and downloads the annual summary. jsPDF is loaded only when asked for. */
export async function exportAnnualPdf({ year, userName, summary, completedGoals, reports, wallets, trends }: AnnualPdfInput) {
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
  doc.text(`Total Income: ${formatCurrency(summary.income, 'USD')}`, 14, 56);
  doc.text(`Total Spent: ${formatCurrency(summary.spent, 'USD')}`, 14, 62);
  doc.text(`Total Saved: ${formatCurrency(summary.saved, 'USD')}`, 14, 68);
  doc.text(`Net (income - spending): ${formatCurrency(summary.net, 'USD')}`, 14, 74);
  doc.text(`Savings Rate (saved / income): ${pct(summary.savingsRate)}`, 14, 80);
  doc.text(`Financial Goals Completed: ${completedGoals}`, 14, 86);

  const headStyles = { fillColor: [37, 99, 235] as [number, number, number] }; // the app's primary blue, #2563eb
  // Where the previous table ended (jspdf-autotable records it on the document)
  const after = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  doc.setFontSize(14);
  doc.text('Monthly Breakdown', 14, 100);
  autoTable(doc, {
    startY: 105,
    head: [['Month', 'Income', 'Spent', 'Saved', 'Net', 'Savings rate']],
    body: reports.map(r => [
      sanitizeText(r.month, 20),
      formatCurrency(r.income, 'USD'),
      formatCurrency(r.spent, 'USD'),
      formatCurrency(r.saved, 'USD'),
      formatCurrency(r.net, 'USD'),
      pct(r.savingsRate),
    ]),
    theme: 'grid',
    headStyles,
  });

  if (wallets.length > 0) {
    doc.setFontSize(14);
    doc.text('Spending by Wallet', 14, after() + 12);
    autoTable(doc, {
      startY: after() + 17,
      head: [['Wallet', 'Spent', 'Spent (USD)']],
      body: wallets.map(w => [sanitizeText(w.wallet, 50), formatCurrency(w.spent, w.currency), formatCurrency(w.spentUsd, 'USD')]),
      theme: 'grid',
      headStyles,
    });
  }

  if (trends.length > 0) {
    doc.setFontSize(14);
    doc.text('Spending by Category: This Month vs Last Month', 14, after() + 12);
    autoTable(doc, {
      startY: after() + 17,
      head: [['Category', 'This month', 'Last month', 'Change', 'Change %']],
      body: trends.map(t => [
        sanitizeText(t.category, 50),
        formatCurrency(t.current, 'USD'),
        formatCurrency(t.previous, 'USD'),
        formatCurrency(t.change, 'USD'),
        t.previous > 0 ? `${t.changePercent.toFixed(1)}%` : 'New',
      ]),
      theme: 'grid',
      headStyles,
    });
  }

  doc.save(`budgetbuddy-annual-summary-${year}.pdf`);
}
