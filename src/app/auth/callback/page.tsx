import { LoaderCircle } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthCallbackClient } from '@/components/auth/AuthCallbackClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Confirming your account',
  robots: { index: false, follow: false },
};

export default function AuthCallbackPage() {
  return (
    <div className="shell flex min-h-[68vh] items-center justify-center py-12 sm:py-16">
      <div className="w-full">
        <Suspense
          fallback={
            <div className="panel-raised mx-auto max-w-lg p-9 text-center" role="status">
              <LoaderCircle size={26} strokeWidth={1.5} className="mx-auto animate-spin text-persimmon-300" aria-hidden />
              <p className="mt-4 text-sm text-bone-400">Preparing your sign-in…</p>
            </div>
          }
        >
          <AuthCallbackClient />
        </Suspense>
      </div>
    </div>
  );
}
