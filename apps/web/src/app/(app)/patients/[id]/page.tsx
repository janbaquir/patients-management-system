import type { Metadata } from 'next';
import { PatientDetails } from './patient-details';

export const metadata: Metadata = { title: 'Patient details' };

export default async function PatientPage({ params }: PageProps<'/patients/[id]'>) {
  const { id } = await params;
  return <PatientDetails id={id} />;
}
