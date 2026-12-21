'use client';

import { RotateCcw } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useEffect } from 'react';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('AKARI route error:', error.message);
  }, [error]);

  return (
    <div className="shell flex min-h-[60vh] items-center justify-center py-16">
      <div className="panel w-full max-w-lg p-8 text-center sm:p-10">
        <p className="eyebrow">The projector jammed</p>
        <h1 className="display-title mt-3 text-[38px] leading-none text-bone-50">Something interrupted the screening.</h1>
        <p className="mt-4 text-pretty text-sm leading-relaxed text-bone-400">
          We couldn’t load this page just now. It may be a temporary catalog outage. Try again, or head back to the lobby.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button type="button" onClick={reset} className="btn btn-primary">
            <RotateCcw size={15} strokeWidth={1.75} aria-hidden />
            Try again
          </button>
          <Link href="/" className="btn btn-secondary">
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
