'use client';

import NextLink from 'next/link';
import type { ComponentProps } from 'react';

type AppLinkProps = ComponentProps<typeof NextLink>;

/**
 * Site-wide replacement for next/link.
 *
 * Next.js prefetches every <Link> that enters the viewport (and every link an
 * auto-rotating carousel swaps in), and each prefetch is a request to a Vercel
 * function that is billed as Fast Origin Transfer even when nobody clicks.
 * AKARI has a tight bandwidth budget, so navigation payloads are only fetched
 * on an actual click. Pass prefetch explicitly if a link truly needs it.
 */
export default function AppLink({ prefetch = false, ...props }: AppLinkProps) {
  return <NextLink prefetch={prefetch} {...props} />;
}
