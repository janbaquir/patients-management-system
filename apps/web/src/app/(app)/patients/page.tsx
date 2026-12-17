import type { Metadata } from 'next';
import { PatientsView } from './patients-view';

export const metadata: Metadata = { title: 'Patients' };

export default function PatientsPage() {
  return (
    <div className="flex flex-col gap-4">
      <PatientsView />
    </div>
  );
}
