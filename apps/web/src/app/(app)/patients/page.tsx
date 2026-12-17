import type { Metadata } from 'next';
import { requireSession } from '@/lib/dal';

export const metadata: Metadata = { title: 'Patients' };

export default async function PatientsPage() {
  await requireSession();
  return <h1 className="text-2xl font-semibold tracking-tight">Patients</h1>;
}
