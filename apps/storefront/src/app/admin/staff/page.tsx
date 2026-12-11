import { StaffAdminClient } from '@/components/admin/staff-admin-client';

export const metadata = { title: 'Staff accounts | RAH BY RABENDA', robots: { index: false, follow: false } };

export default function AdminStaffPage() {
  return <main className="admin-page"><StaffAdminClient /></main>;
}
