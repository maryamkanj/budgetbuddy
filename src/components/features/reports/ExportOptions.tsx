import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Download, FileText, PieChart } from 'lucide-react';

interface ExportOptionsProps {
  onMonthlyCsv: () => void;
  onAnnualPdf: () => void;
  onCategoryCsv: () => void;
}

export function ExportOptions({ onMonthlyCsv, onAnnualPdf, onCategoryCsv }: ExportOptionsProps) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Download className="h-5 w-5 text-primary-text" />
          Export Options
        </CardTitle>
        <CardDescription>
          Download your financial data in various formats
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-4">
          <Button variant="outline" className="h-auto md:h-auto min-h-24 flex-col whitespace-normal text-center leading-snug py-4" onClick={onMonthlyCsv}>
            <Download className="size-6" />
            <span>Monthly Report (CSV)</span>
          </Button>
          <Button variant="outline" className="h-auto md:h-auto min-h-24 flex-col whitespace-normal text-center leading-snug py-4" onClick={onAnnualPdf}>
            <FileText className="size-6" />
            <span>Annual Summary (PDF)</span>
          </Button>
          <Button variant="outline" className="h-auto md:h-auto min-h-24 flex-col whitespace-normal text-center leading-snug py-4" onClick={onCategoryCsv}>
            <PieChart className="size-6" />
            <span>Category Analysis (CSV)</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
