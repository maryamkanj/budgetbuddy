import { ShieldCheck } from 'lucide-react';

export function DataProtectionNote() {
  return (
    <div className="p-5 rounded-2xl bg-foreground/5 border border-foreground/5">
      <p className="font-display font-bold text-foreground mb-1.5 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary-text" aria-hidden="true" />
        How your data is protected
      </p>
      <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground">
        <li>Row Level Security in the database means each account can only read and change its own rows.</li>
        <li>No card or bank details are stored. You only enter amounts and descriptions yourself.</li>
        <li>You can export everything as CSV, or permanently delete your account and data from Settings.</li>
      </ul>
    </div>
  );
}
