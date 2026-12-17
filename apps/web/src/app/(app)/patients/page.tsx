import type { Metadata } from 'next';
import { requireSession } from '@/lib/dal';
import { PatientsTable } from './patients-table';

export const metadata: Metadata = { title: 'Patients' };

export default async function PatientsPage() {
  const session = await requireSession();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Patients</h1>
      <PatientsTable role={session.role} />
    </div>
  );
}
