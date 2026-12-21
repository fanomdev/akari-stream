import { CircleAlert, SearchX } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
  icon,
  className,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('panel flex flex-col items-center px-6 py-14 text-center sm:py-16', className)}>
      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-bone-50/10 bg-ink-800 text-bone-300">
        {icon ?? <SearchX size={20} strokeWidth={1.5} aria-hidden />}
      </span>
      <h2 className="display-title mt-5 text-[28px] leading-none text-bone-50">{title}</h2>
      <p className="mt-3 max-w-md text-pretty text-sm leading-relaxed text-bone-400">{description}</p>
      {actionHref && actionLabel ? (
        <Link href={actionHref} className="btn btn-primary mt-6">
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}

export function InlineNotice({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warning' }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm leading-relaxed',
        tone === 'warning'
          ? 'border-persimmon-400/25 bg-persimmon-400/[0.07] text-bone-100'
          : 'border-bone-50/10 bg-bone-50/[0.03] text-bone-300',
      )}
    >
      <CircleAlert size={16} strokeWidth={1.5} className={cn('mt-0.5 shrink-0', tone === 'warning' ? 'text-persimmon-300' : 'text-bone-400')} aria-hidden />
      <div>{children}</div>
    </div>
  );
}
