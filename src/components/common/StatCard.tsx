import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number | React.ReactNode;
  icon: LucideIcon;
  description?: string;
  trend?: {
    value: React.ReactNode;
    isPositive?: boolean;
    label?: string;
  };
  iconColor?: string;
  iconBgColor?: string;
  className?: string;
}

export function StatCard({
  title,
  value,
  icon: Icon,
  description,
  trend,
  iconColor = 'text-primary-text',
  iconBgColor = 'bg-primary/10',
  className
}: StatCardProps) {
  return (
    <Card className={cn(
      "transition-all duration-300 hover:-translate-y-0.5 hover:bg-card/80 group",
      className
    )}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
          {title}
        </CardTitle>
        <div className={cn("p-2 rounded-xl backdrop-blur-md", iconBgColor)}>
          <Icon className={cn("h-4 w-4", iconColor)} />
        </div>
      </CardHeader>
      <CardContent className="@container">
        <div className="flex flex-wrap items-baseline gap-2">
          <div className="min-w-0 max-w-full text-[length:clamp(1rem,9cqi,1.5rem)] font-bold tracking-tight text-foreground font-mono [overflow-wrap:anywhere]">
            {value}
          </div>
          {trend && (
            <span className={cn(
              "text-2xs sm:text-xs font-semibold px-2 py-0.5 rounded-full",
              trend.isPositive !== undefined
                ? (trend.isPositive ? 'bg-income/10 text-income' : 'bg-expense/10 text-expense')
                : 'bg-muted/10 text-muted-foreground'
            )}>
              {trend.value}
            </span>
          )}
        </div>
        {description && (
          <p className="text-2xs text-muted-foreground mt-1 font-medium uppercase">
            {description}
          </p>
        )}
        {trend?.label && !description && (
          <p className="text-2xs text-muted-foreground mt-1 font-medium uppercase">
            {trend.label}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
