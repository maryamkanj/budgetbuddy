import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
  className?: string;
}

export function PageHeader({
  title,
  description,
  action,
  icon: Icon,
  className
}: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 lg:gap-8 transition-all pb-2", className)}>
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-5xl lg:text-5xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-br from-foreground via-foreground/90 to-primary/50 drop-shadow-sm font-archivo flex items-center gap-3">
          {title}
          {Icon && <Icon className="h-8 w-8 text-primary-text" />}
        </h1>
        {description && (
          <p className="text-sm sm:text-base lg:text-lg text-muted-foreground font-medium max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {action && (
        <div className="w-full lg:w-auto">
          {action}
        </div>
      )}
    </div>
  );
}
