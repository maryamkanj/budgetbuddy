import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TrendingUp, AlertTriangle} from 'lucide-react';
import Link from 'next/link';
import { useSubscription } from '@/providers/SubscriptionProvider';
import { isUnlimited } from '@/lib/config/plans';

interface UsageMeterProps {
  title: string;
  current: number;
  limit: number;
  unit: string;
  icon?: React.ReactNode;
  warningThreshold?: number;
  showUpgradeButton?: boolean;
  upgradeLink?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function UsageMeter({
  title,
  current,
  limit,
  unit,
  icon,
  warningThreshold = 80,
  showUpgradeButton = false,
  upgradeLink = '/subscription',
  size = 'md',
  className = ''
}: UsageMeterProps) {
  const unlimited = isUnlimited(limit);
  const rawPercentage = unlimited ? 0 : (current / limit) * 100;
  const displayPercentage = Math.round(rawPercentage);
  const barPercentage = Math.min(rawPercentage, 100);
  const isNearLimit = rawPercentage >= warningThreshold;
  const isAtLimit = rawPercentage >= 100;

  const getSizeStyles = (size: string) => {
    switch (size) {
      case 'sm':
        return 'p-3';
      case 'lg':
        return 'p-6';
      default:
        return 'p-4';
    }
  };

  const getProgressColor = () => {
    if (isAtLimit) return 'bg-destructive shadow-glow-danger';
    if (isNearLimit) return 'bg-warning shadow-glow-warning';
    return 'bg-primary shadow-glow-primary';
  };

  const getBadgeVariant = () => {
    if (isAtLimit) return 'destructive';
    if (isNearLimit) return 'outline';
    return 'default';
  };

  const getBadgeText = () => {
    if (isAtLimit) return 'Limit Reached';
    if (isNearLimit) return 'Near Limit';
    return 'Active';
  };

  return (
    <Card className={`border-border shadow-sm rounded-2xl bg-card/60 backdrop-blur-md ${getSizeStyles(size)} ${className}`}>
      <CardContent className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex min-w-0 items-center gap-2">
            {icon}
            <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">{title}</h3>
          </div>
          <Badge variant={getBadgeVariant()} className="text-2xs font-black uppercase tracking-widest px-2 py-0.5 rounded-lg">
            {getBadgeText()}
          </Badge>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap justify-between gap-x-2 text-xs font-mono">
            <span className="text-muted-foreground font-medium">
              {unlimited
                ? `${current.toLocaleString('en-US')} ${unit}`
                : `${current.toLocaleString('en-US')} / ${limit.toLocaleString('en-US')} ${unit}`}
            </span>
            <span className={`font-black ${isAtLimit ? 'text-destructive' :
                isNearLimit ? 'text-warning' :
                  'text-primary-text'
              }`}>
              {unlimited ? 'Unlimited' : `${displayPercentage}%`}
            </span>
          </div>

          {!unlimited && (
            <div className="relative h-2 w-full bg-foreground/5 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-out ${getProgressColor()}`}
                style={{ width: `${barPercentage}%` }}
              />
            </div>
          )}

          {(isNearLimit || isAtLimit) && (
            <div className={`flex items-start gap-2 text-2xs leading-tight ${isAtLimit ? 'text-destructive font-bold' : 'text-warning font-medium'
              }`}>
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
              <span>
                {isAtLimit
                  ? `Limit reached. Upgrade to unlock more.`
                  : `Approaching limit. Consider upgrading.`
                }
              </span>
            </div>
          )}

          {showUpgradeButton && (isNearLimit || isAtLimit) && (
            <div className="pt-2">
              <Button asChild className="w-full bg-gradient-to-br from-primary via-primary/95 to-primary/90 text-white shadow-lg shadow-primary/20 rounded-xl px-4 h-11 md:h-9 text-2xs font-black uppercase tracking-widest transition-all">
                <Link href={upgradeLink}>
                  Upgrade Plan
                </Link>
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function WalletUsageMeter({ current, showUpgradeButton = true }: {
  current: number;
  showUpgradeButton?: boolean;
}) {
  const { plan } = useSubscription();
  return (
    <UsageMeter
      title="Wallets"
      current={current}
      limit={plan.limits.wallets}
      unit="wallets"
      showUpgradeButton={showUpgradeButton}
      size="sm"
    />
  );
}

export function TransactionUsageMeter({ current, showUpgradeButton = true }: {
  current: number;
  showUpgradeButton?: boolean;
}) {
  const { plan } = useSubscription();
  const limit = plan.limits.transactions;

  return (
    <UsageMeter
      title="Monthly Transactions"
      current={current}
      limit={limit}
      unit="transactions"
      icon={<TrendingUp className="h-4 w-4 text-primary-text" />}
      warningThreshold={80}
      showUpgradeButton={showUpgradeButton}
      size="sm"
    />
  );
}

export function GoalUsageMeter({ current, showUpgradeButton = true }: {
  current: number;
  showUpgradeButton?: boolean;
}) {
  const { plan } = useSubscription();
  const limit = plan.limits.goals;

  return (
    <UsageMeter
      title="Active Goals"
      current={current}
      limit={limit}
      unit="goals"
      icon={<TrendingUp className="h-4 w-4 text-primary-text" />}
      warningThreshold={80}
      showUpgradeButton={showUpgradeButton}
      size="sm"
    />
  );
}

export function SalaryUsageMeter({ current, showUpgradeButton = true }: {
  current: number;
  showUpgradeButton?: boolean;
}) {
  const { plan } = useSubscription();
  const limit = plan.limits.salaries;

  return (
    <UsageMeter
      title="Salary Profiles"
      current={current}
      limit={limit}
      unit="salaries"
      icon={<TrendingUp className="h-4 w-4 text-primary-text" />}
      warningThreshold={100}
      showUpgradeButton={showUpgradeButton}
      size="sm"
    />
  );
}
