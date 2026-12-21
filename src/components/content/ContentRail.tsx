'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface ContentRailProps {
  children: ReactNode;
  label: string;
  className?: string;
}

export function ContentRail({ children, label, className }: ContentRailProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = useCallback(() => {
    const element = scrollerRef.current;
    if (!element) return;
    setCanLeft(element.scrollLeft > 4);
    setCanRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 4);
  }, []);

  useEffect(() => {
    update();
    const element = scrollerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [update]);

  function scroll(direction: -1 | 1) {
    const element = scrollerRef.current;
    if (!element) return;
    element.scrollBy({ left: direction * Math.max(280, element.clientWidth * 0.78), behavior: 'smooth' });
  }

  return (
    <div className={cn('relative', className)}>
      <div
        ref={scrollerRef}
        onScroll={update}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 outline-none ring-persimmon-400 focus-visible:ring-2 sm:-mx-9 sm:gap-5 sm:px-9 xl:-mx-12 xl:px-12"
      >
        {children}
      </div>
      <div className="pointer-events-none absolute -top-[54px] right-0 hidden items-center gap-1.5 sm:flex">
        <button
          type="button"
          onClick={() => scroll(-1)}
          disabled={!canLeft}
          aria-label={`Scroll ${label} left`}
          className={cn(
            'pointer-events-auto flex h-9 w-9 items-center justify-center rounded-lg border border-bone-50/10 text-bone-200 transition-colors hover:border-bone-50/25 hover:bg-bone-50/[0.05]',
            !canLeft && 'cursor-not-allowed opacity-30 hover:border-bone-50/10 hover:bg-transparent',
          )}
        >
          <ChevronLeft size={17} strokeWidth={1.5} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => scroll(1)}
          disabled={!canRight}
          aria-label={`Scroll ${label} right`}
          className={cn(
            'pointer-events-auto flex h-9 w-9 items-center justify-center rounded-lg border border-bone-50/10 text-bone-200 transition-colors hover:border-bone-50/25 hover:bg-bone-50/[0.05]',
            !canRight && 'cursor-not-allowed opacity-30 hover:border-bone-50/10 hover:bg-transparent',
          )}
        >
          <ChevronRight size={17} strokeWidth={1.5} aria-hidden />
        </button>
      </div>
    </div>
  );
}
