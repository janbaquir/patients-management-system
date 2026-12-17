import type { Metadata } from 'next';
import { requireSession } from '@/lib/dal';
import { PatientsView } from './patients-view';

export const metadata: Metadata = { title: 'Patients' };

export default async function PatientsPage() {
  const session = await requireSession();
  return (
    <div className="flex flex-col gap-4">
      <PatientsView role={session.role} />
    </div>
  );
}
