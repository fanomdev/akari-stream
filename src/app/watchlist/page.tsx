import type { Metadata } from 'next';
import { WatchlistClient } from '@/components/watchlist/WatchlistClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Watchlist',
  description: 'Your saved anime, open films and Continue watching list — kept on this device or synced to your AKARI account.',
  robots: { index: false, follow: true },
};

export default function WatchlistPage() {
  return <WatchlistClient />;
}
