import { ArrowUpRight } from 'lucide-react';
import Link from '@/components/navigation/AppLink';

interface SectionHeadingProps {
  title: string;
  jp?: string;
  description?: string;
  href?: string;
  linkLabel?: string;
}

export function SectionHeading({ title, jp, description, href, linkLabel = 'View all' }: SectionHeadingProps) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4 sm:mb-6">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2.5">
          <h2 className="display-title text-[28px] leading-none text-bone-50 sm:text-[34px]">{title}</h2>
          {jp ? <span className="font-jp text-[11px] text-bone-500">{jp}</span> : null}
        </div>
        {description ? <p className="mt-2 max-w-xl text-sm leading-relaxed text-bone-400">{description}</p> : null}
      </div>
      {href ? (
        <Link href={href} className="link-quiet inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium">
          {linkLabel}
          <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}
