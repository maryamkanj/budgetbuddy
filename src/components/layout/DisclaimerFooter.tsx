import Link from 'next/link';

export function DisclaimerFooter({ className = '' }: { className?: string }) {
  return (
    <footer className={`px-4 py-4 text-center text-xs text-muted-foreground ${className}`}>
      Portfolio project, not financial advice. No real payments are taken.{' '}
      <Link href="/privacy-policy" className="underline underline-offset-2 hover:text-foreground">
        Privacy
      </Link>
    </footer>
  );
}
