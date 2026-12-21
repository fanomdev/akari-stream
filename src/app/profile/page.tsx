import type { Metadata } from 'next';
import { ProfileClient } from '@/components/auth/ProfileClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Profile',
  description: 'Manage your AKARI account, display name, password and synced library.',
  robots: { index: false, follow: true },
};

export default function ProfilePage() {
  return <ProfileClient />;
}
