'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CategoriesCard } from '@/components/features/settings/CategoriesCard';
import { DataProtectionNote } from '@/components/features/settings/DataProtectionNote';
import { getExportDataAction } from '@/lib/actions/exportData';
import { buildDataExportCsv } from '@/lib/utils/dataExport';
import { downloadFile } from '@/lib/utils/download';

export function DataTab() {
  const [exporting, setExporting] = useState(false);

  const handleExportData = async () => {
    setExporting(true);
    try {
      const result = await getExportDataAction();
      if (!result.success) {
        toast.error('Could not export your data. Please try again.');
        return;
      }
      const today = new Date().toISOString().split('T')[0];
      downloadFile(buildDataExportCsv(result.data), `budgetbuddy-data-${today}.csv`, 'text/csv');
      toast.success('Data exported as CSV successfully');
    } catch {
      toast.error('Could not export your data. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card className="border-foreground/10 shadow-premium bg-card/50 backdrop-blur-md">
      <CardHeader className="pb-4 sm:pb-6">
        <CardTitle className="flex items-center gap-3 text-lg sm:text-xl font-brand">
          <Download className="h-5 w-5 text-brand-blue" />
          Data & Privacy
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-8">
        <CategoriesCard />
        <DataProtectionNote />
        <div className="p-5 rounded-2xl bg-foreground/5 border border-foreground/5">
          <p className="font-display font-bold text-foreground mb-1.5">Export Your Data</p>
          <p className="text-xs sm:text-sm text-muted-foreground mb-5">
            Download your profile, transactions, goals, salaries and allocations as a CSV file.
          </p>
          <Button
            onClick={handleExportData}
              disabled={exporting}
            className="w-full bg-brand-blue text-white hover:brightness-110"
          >
            <Download className="h-4 w-4 mr-2" />
            Export Data as CSV
          </Button>
        </div>
        <div className="p-5 rounded-2xl bg-foreground/5 border border-foreground/5">
          <p className="font-display font-bold text-foreground mb-1.5">Privacy Policy</p>
          <p className="text-xs sm:text-sm text-muted-foreground mb-5">
            Review how we process and protect your financial information.
          </p>
          <Link href="/privacy-policy" className="w-full">
            <Button
              variant="ghost"
              className="w-full border border-foreground/10 hover:bg-foreground/5"
            >
              Read Privacy Policy
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
