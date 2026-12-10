import type { Metadata } from 'next';
import { AdminHomeClient } from '@/components/admin/admin-home-client';

export const metadata: Metadata = {
  title: 'Staff workspace',
  robots: { index: false, follow: false },
};

export default function AdminHomePage() {
  return <AdminHomeClient />;
}
